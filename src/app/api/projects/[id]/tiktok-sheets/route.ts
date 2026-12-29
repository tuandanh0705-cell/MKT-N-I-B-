import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canAccessProject } from "@/lib/permissions";
import { normalizeChannelStrategy } from "@/lib/tiktok-plan";
import {
  makeTikTokGoogleSheetId,
  normalizeTikTokGoogleSheets,
  parseGoogleSheetUrl,
  type TikTokGoogleSheetItem,
} from "@/lib/tiktok-google-sheets";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const MAX_TIKTOK_SHEETS = 30;

function readOverviewObj(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) };
  }
  return {};
}

export async function GET(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem dự án này." },
      { status: 403 }
    );
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { overviewJson: true },
  });
  if (!project) {
    return NextResponse.json({ error: "Không tìm thấy dự án." }, { status: 404 });
  }

  const sheets = normalizeTikTokGoogleSheets(project.overviewJson);
  const tiktokStrategy = normalizeChannelStrategy(project.overviewJson, "TIKTOK");

  return NextResponse.json({
    sheets,
    fallbackPlanSheetUrl: tiktokStrategy.planSheetUrl || null,
  });
}

export async function POST(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) {
    return NextResponse.json(
      { error: "Bạn không có quyền cập nhật sheet trong dự án này." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = parseGoogleSheetUrl(body.url);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { overviewJson: true },
    });
    if (!project) {
      return NextResponse.json({ error: "Không tìm thấy dự án." }, { status: 404 });
    }

    const overviewObj = readOverviewObj(project.overviewJson);
    const existing = normalizeTikTokGoogleSheets(overviewObj);

    if (existing.length >= MAX_TIKTOK_SHEETS) {
      return NextResponse.json(
        { error: `Mỗi dự án tối đa ${MAX_TIKTOK_SHEETS} link Sheet.` },
        { status: 400 }
      );
    }

    const customTitle = String(body.title ?? "").trim().slice(0, 120);
    const nowIso = new Date().toISOString();

    // Nếu dán trùng chính xác cùng spreadsheetId + gid thì chuyển sang mở luôn sheet đó (và cập nhật tên nếu có)
    const duplicate = existing.find((item) => {
      if (parsed.data.spreadsheetId && item.spreadsheetId) {
        return (
          item.spreadsheetId === parsed.data.spreadsheetId &&
          (item.gid || "") === (parsed.data.gid || "")
        );
      }
      return item.url === parsed.data.canonicalUrl;
    });

    let nextSheets: TikTokGoogleSheetItem[];
    let targetSheet: TikTokGoogleSheetItem;

    if (duplicate) {
      targetSheet = {
        ...duplicate,
        title: customTitle || duplicate.title,
        url: parsed.data.canonicalUrl,
        isPublishedReadOnly: parsed.data.isPublishedReadOnly,
        updatedAt: nowIso,
      };
      nextSheets = existing.map((item) =>
        item.id === duplicate.id ? targetSheet : item
      );
    } else {
      targetSheet = {
        id: makeTikTokGoogleSheetId(),
        title: customTitle || `Kịch bản Sheet ${existing.length + 1}`,
        url: parsed.data.canonicalUrl,
        spreadsheetId: parsed.data.spreadsheetId,
        gid: parsed.data.gid,
        isPublishedReadOnly: parsed.data.isPublishedReadOnly,
        addedByName: user.name,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      nextSheets = [...existing, targetSheet];
    }

    const nextOverview = {
      ...overviewObj,
      tiktokGoogleSheets: nextSheets,
    };

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: {
        overviewJson: nextOverview as unknown as Prisma.InputJsonValue,
      },
      select: { overviewJson: true },
    });

    return NextResponse.json(
      {
        sheet: targetSheet,
        sheets: nextSheets,
        overviewJson: updated.overviewJson,
        existed: Boolean(duplicate),
      },
      { status: duplicate ? 200 : 201 }
    );
  } catch (err) {
    console.error("Add TikTok Google Sheet error:", err);
    return NextResponse.json(
      { error: "Không thể gắn link Google Sheet." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) {
    return NextResponse.json(
      { error: "Bạn không có quyền sửa sheet trong dự án này." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const sheetId = String(body.sheetId ?? "").trim();
    if (!sheetId) {
      return NextResponse.json({ error: "Thiếu mã sheet cần sửa." }, { status: 400 });
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { overviewJson: true },
    });
    if (!project) {
      return NextResponse.json({ error: "Không tìm thấy dự án." }, { status: 404 });
    }

    const overviewObj = readOverviewObj(project.overviewJson);
    const existing = normalizeTikTokGoogleSheets(overviewObj);
    const found = existing.find((item) => item.id === sheetId);
    if (!found) {
      return NextResponse.json(
        { error: "Không tìm thấy sheet trong dự án." },
        { status: 404 }
      );
    }

    let nextUrl = found.url;
    let nextSpreadsheetId = found.spreadsheetId;
    let nextGid = found.gid;
    let nextPublishedReadOnly = found.isPublishedReadOnly;

    if (body.url !== undefined) {
      const parsed = parseGoogleSheetUrl(body.url);
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      nextUrl = parsed.data.canonicalUrl;
      nextSpreadsheetId = parsed.data.spreadsheetId;
      nextGid = parsed.data.gid;
      nextPublishedReadOnly = parsed.data.isPublishedReadOnly;
    }

    const nextTitle =
      body.title !== undefined
        ? String(body.title ?? "").trim().slice(0, 120) || found.title
        : found.title;

    const updatedItem: TikTokGoogleSheetItem = {
      ...found,
      title: nextTitle,
      url: nextUrl,
      spreadsheetId: nextSpreadsheetId,
      gid: nextGid,
      isPublishedReadOnly: nextPublishedReadOnly,
      updatedAt: new Date().toISOString(),
    };

    const nextSheets = existing.map((item) =>
      item.id === sheetId ? updatedItem : item
    );

    const nextOverview = {
      ...overviewObj,
      tiktokGoogleSheets: nextSheets,
    };

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: {
        overviewJson: nextOverview as unknown as Prisma.InputJsonValue,
      },
      select: { overviewJson: true },
    });

    return NextResponse.json({
      sheet: updatedItem,
      sheets: nextSheets,
      overviewJson: updated.overviewJson,
    });
  } catch (err) {
    console.error("Update TikTok Google Sheet error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật link Google Sheet." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) {
    return NextResponse.json(
      { error: "Bạn không có quyền gỡ sheet trong dự án này." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    let sheetId = String(searchParams.get("sheetId") ?? "").trim();
    if (!sheetId) {
      const body = await request.json().catch(() => ({}));
      sheetId = String((body as Record<string, unknown>).sheetId ?? "").trim();
    }
    if (!sheetId) {
      return NextResponse.json({ error: "Thiếu mã sheet cần gỡ." }, { status: 400 });
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { overviewJson: true },
    });
    if (!project) {
      return NextResponse.json({ error: "Không tìm thấy dự án." }, { status: 404 });
    }

    const overviewObj = readOverviewObj(project.overviewJson);
    const existing = normalizeTikTokGoogleSheets(overviewObj);
    const nextSheets = existing.filter((item) => item.id !== sheetId);

    const nextOverview = {
      ...overviewObj,
      tiktokGoogleSheets: nextSheets,
    };

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: {
        overviewJson: nextOverview as unknown as Prisma.InputJsonValue,
      },
      select: { overviewJson: true },
    });

    return NextResponse.json({
      sheets: nextSheets,
      overviewJson: updated.overviewJson,
    });
  } catch (err) {
    console.error("Delete TikTok Google Sheet error:", err);
    return NextResponse.json(
      { error: "Không thể gỡ link Google Sheet." },
      { status: 500 }
    );
  }
}
