import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { loadWorkReportBundle } from "@/lib/work-report-server";
import { buildWorkReportExcelBuffer } from "@/lib/work-report-excel";
import {
  formatDateVnShort,
  TASK_NATURE_META,
} from "@/lib/report-grouping";
import type { TaskType } from "@/generated/prisma/client";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const reqUrl = new URL(request.url);
    const { searchParams } = reqUrl;
    const periodParam = (searchParams.get("period") || "WEEKLY").toUpperCase();
    const period: "WEEKLY" | "MONTHLY" =
      periodParam === "MONTHLY" ? "MONTHLY" : "WEEKLY";
    const weekParam = searchParams.get("weekStart");
    const monthParam = searchParams.get("month");
    const projectIdFilter = searchParams.get("projectId");
    const taskTypeFilter = searchParams.get("taskType");

    const bundle = await loadWorkReportBundle({
      user,
      weekParam,
      monthParam,
      origin: reqUrl.origin,
      includeProjectTasks: true,
      projectIdFilter,
      taskTypeFilter,
    });

    const activeWindow = period === "WEEKLY" ? bundle.weekly : bundle.monthly;
    const periodLabel =
      period === "WEEKLY"
        ? `${formatDateVnShort(bundle.weekStart)} → ${formatDateVnShort(bundle.weekEnd)}`
        : `Tháng ${bundle.monthKey.split("-").reverse().join("/")}`;

    const filterParts: string[] = [];
    if (projectIdFilter && projectIdFilter !== "ALL") {
      if (projectIdFilter === "__NO_PROJECT__") {
        filterParts.push("Không thuộc dự án");
      } else {
        const matchedProj = activeWindow.byProject.find(
          (p) => p.projectId === projectIdFilter
        );
        if (matchedProj) filterParts.push(`Dự án: ${matchedProj.name}`);
      }
    }
    if (taskTypeFilter && taskTypeFilter !== "ALL") {
      const meta = TASK_NATURE_META[taskTypeFilter as TaskType];
      if (meta) filterParts.push(`Tính chất: ${meta.label}`);
    }

    const buffer = await buildWorkReportExcelBuffer({
      period,
      periodLabel,
      filterLabel: filterParts.length > 0 ? filterParts.join(" • ") : undefined,
      exportedByName: user.name,
      members: activeWindow.byMember,
      projects: activeWindow.byProject,
      weeklyProjectsForNotes: bundle.weekly.byProject,
      projectTasks: activeWindow.projectTasks ?? [],
    });

    const fileSuffix =
      period === "WEEKLY"
        ? `tuan-${bundle.weekStart}`
        : `thang-${bundle.monthKey}`;
    const filename = `bao-cao-cong-viec-${fileSuffix}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Work report Excel export error:", err);
    return NextResponse.json(
      { error: "Không thể xuất file Excel báo cáo công việc." },
      { status: 500 }
    );
  }
}
