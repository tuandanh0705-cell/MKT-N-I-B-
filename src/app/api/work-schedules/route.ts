import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getVnWeekBounds } from "@/lib/dates";
import {
  buildWorkScheduleKey,
  normalizeWorkWeekStart,
  sanitizeWeeklyShifts,
} from "@/lib/work-schedule";
import { getWeeklyWorkSchedules } from "@/lib/work-schedule-server";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const weekStartParam = searchParams.get("weekStart");
  const weekStart = weekStartParam
    ? normalizeWorkWeekStart(weekStartParam)
    : getVnWeekBounds().weekStartStr;

  const schedules = await getWeeklyWorkSchedules(weekStart);
  return NextResponse.json({ weekStart, schedules });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const weekStart = normalizeWorkWeekStart(
      typeof body.weekStart === "string"
        ? body.weekStart
        : getVnWeekBounds().weekStartStr
    );
    const targetUserId =
      user.role === "LEADER" && typeof body.userId === "string" && body.userId.trim()
        ? body.userId.trim()
        : user.id;

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        name: true,
        title: true,
        avatarColor: true,
        pirateCharacter: true,
        departmentScope: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: "Không tìm thấy nhân sự đăng ký lịch làm việc." },
        { status: 404 }
      );
    }

    const shifts = sanitizeWeeklyShifts(body.shifts);
    const note = String(body.note ?? "").trim().slice(0, 220);
    const updatedAt = new Date().toISOString();
    const key = buildWorkScheduleKey(weekStart, targetUser.id);

    await prisma.appSetting.upsert({
      where: { key },
      create: {
        key,
        value: JSON.stringify({
          weekStart,
          userId: targetUser.id,
          shifts,
          note,
          updatedAt,
        }),
      },
      update: {
        value: JSON.stringify({
          weekStart,
          userId: targetUser.id,
          shifts,
          note,
          updatedAt,
        }),
      },
    });

    return NextResponse.json(
      {
        schedule: {
          id: key,
          weekStart,
          userId: targetUser.id,
          shifts,
          note,
          updatedAt,
          user: {
            id: targetUser.id,
            name: targetUser.name,
            title: targetUser.title,
            avatarColor: targetUser.avatarColor,
            pirateCharacter: targetUser.pirateCharacter ?? null,
            departmentScope: targetUser.departmentScope,
          },
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Save work schedule error:", err);
    return NextResponse.json(
      { error: "Không thể lưu đăng ký lịch làm việc." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const weekStart = normalizeWorkWeekStart(
    searchParams.get("weekStart") || getVnWeekBounds().weekStartStr
  );
  const requestedUserId = searchParams.get("userId")?.trim() || user.id;

  if (user.role !== "LEADER" && requestedUserId !== user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền xóa lịch làm việc của người khác." },
      { status: 403 }
    );
  }

  const key = buildWorkScheduleKey(weekStart, requestedUserId);
  await prisma.appSetting.deleteMany({ where: { key } });
  return NextResponse.json({ ok: true });
}
