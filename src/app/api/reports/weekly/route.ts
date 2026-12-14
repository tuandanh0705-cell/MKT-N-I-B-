import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canAccessProject } from "@/lib/permissions";
import { getVnWeekBounds } from "@/lib/dates";
import { createNotification } from "@/lib/notifications";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();

    if (body.action === "SEND_TO_LEADER") {
      const period = body.period === "MONTHLY" ? "MONTHLY" : "WEEKLY";
      const periodLabel = String(body.periodLabel ?? "");
      const summaryText = String(body.summaryText ?? "").trim();

      const leaders = await prisma.user.findMany({
        where: { role: "LEADER", isActive: true },
        select: { id: true },
      });

      for (const l of leaders) {
        await createNotification({
          userId: l.id,
          type: "SYSTEM",
          title: `📋 Báo cáo Công việc ${
            period === "WEEKLY" ? "Tuần" : "Tháng"
          } (${periodLabel}) — ${user.name}`,
          message:
            summaryText ||
            `${user.name} vừa gửi bảng tổng kết công việc kỳ ${periodLabel}. Bấm để xem chi tiết!`,
          linkUrl: "/reports",
        });
      }

      return NextResponse.json({
        ok: true,
        notifiedCount: leaders.length,
        message: "Đã gửi báo cáo công việc & bắn thông báo tới Leader!",
      });
    }

    const projectId = String(body.projectId ?? "");
    if (!projectId) {
      return NextResponse.json({ error: "Thiếu projectId" }, { status: 400 });
    }

    const allowed = await canAccessProject(user, projectId);
    if (!allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền ghi báo cáo dự án này." },
        { status: 403 }
      );
    }

    const { weekStartStr } = getVnWeekBounds();
    const weekStart = body.weekStart ? String(body.weekStart) : weekStartStr;

    const saved = await prisma.weeklyReportNote.upsert({
      where: { projectId_weekStart: { projectId, weekStart } },
      update: {
        authorId: user.id,
        highlights: body.highlights ? String(body.highlights) : null,
        blockers: body.blockers ? String(body.blockers) : null,
        proposals: body.proposals ? String(body.proposals) : null,
      },
      create: {
        projectId,
        authorId: user.id,
        weekStart,
        highlights: body.highlights ? String(body.highlights) : null,
        blockers: body.blockers ? String(body.blockers) : null,
        proposals: body.proposals ? String(body.proposals) : null,
      },
    });

    return NextResponse.json({ note: saved });
  } catch (err) {
    console.error("Save weekly note error:", err);
    return NextResponse.json(
      { error: "Không thể lưu ghi chú báo cáo tuần." },
      { status: 500 }
    );
  }
}
