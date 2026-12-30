import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/lib/auth";
import {
  buildProjectVisibilityWhere,
  buildTaskVisibilityWhere,
} from "@/lib/permissions";
import {
  getVnDateString,
  getVnMonthBounds,
  getVnWeekBounds,
  getVnWeekBoundsFromStart,
} from "@/lib/dates";
import {
  computeDailyKpiProgress,
  countKpiWorkingDays,
  resolveEffectiveDailyKpi,
  summarizeDailyKpiText,
} from "@/lib/daily-kpi";
import {
  buildMemberWorkBreakdown,
  COMPLETED_REPORT_STATUSES,
  isSystemAdminAccount,
  resolveBestTaskOutputLink,
  sortMembersByWorkload,
  TASK_NATURE_META,
  type MemberDetailedTaskRow,
  type MemberNatureGroup,
  type ProjectDetailedTaskRow,
} from "@/lib/report-grouping";
import { isNoProjectSlug } from "@/lib/constants";
import type { TaskType } from "@/generated/prisma/client";

export interface WorkReportProjectRow {
  projectId: string;
  slug: string;
  name: string;
  color: string;
  kpiNote: string | null;
  targets: { social: number; ads: number; image: number; video: number };
  actuals: {
    totalTasks: number;
    doneTasks: number;
    totalQuantity: number;
    doneQuantity: number;
    socialTotal: number;
    socialDone: number;
    adsTotal: number;
    adsDone: number;
    imageTotal: number;
    imageDone: number;
    videoTotal: number;
    videoDone: number;
    otherTotal: number;
    otherDone: number;
    onTimeCount: number;
    lateCount: number;
  };
  note: {
    highlights: string | null;
    blockers: string | null;
    proposals: string | null;
    author?: { name: string } | null;
  } | null;
}

export interface WorkReportMemberRow {
  userId: string;
  name: string;
  title: string;
  departmentScope: string;
  avatarColor: string;
  pirateCharacter: string | null;
  assignedCount: number;
  completedCount: number;
  activeCount: number;
  onTimeCount: number;
  lateCount: number;
  onTimeRate: number;
  dailyKpiTargetSummary: string;
  kpiWorkingDays: number;
  kpiExpectedQty: number;
  kpiDoneQty: number;
  kpiCompletionRate: number;
  totalQuantity: number;
  assignedQuantity: number;
  completedQuantity: number;
  natureGroups: MemberNatureGroup[];
  detailedTasks: MemberDetailedTaskRow[];
  revisionTotal: number;
}

export interface WorkReportWindowData {
  byProject: WorkReportProjectRow[];
  byMember: WorkReportMemberRow[];
  projectTasks?: ProjectDetailedTaskRow[];
}

export interface WorkReportBundle {
  weekStart: string;
  weekEnd: string;
  monthKey: string;
  monthStart: string;
  monthEnd: string;
  weekly: WorkReportWindowData;
  monthly: WorkReportWindowData;
}

export async function loadWorkReportBundle(params: {
  user: AuthUser;
  weekParam?: string | null;
  monthParam?: string | null;
  origin?: string;
  includeProjectTasks?: boolean;
  projectIdFilter?: string | null;
  taskTypeFilter?: string | null;
}): Promise<WorkReportBundle> {
  const {
    user,
    weekParam,
    monthParam,
    origin,
    includeProjectTasks = false,
    projectIdFilter,
    taskTypeFilter,
  } = params;
  const currentUserId = user.id;
  const isLeader = user.role === "LEADER";

  const weekBounds = weekParam
    ? getVnWeekBoundsFromStart(weekParam)
    : getVnWeekBounds();
  const monthBounds = getVnMonthBounds(monthParam || undefined);
  const todayStr = getVnDateString();
  const minStartStr =
    weekBounds.weekStartStr < monthBounds.monthStartStr
      ? weekBounds.weekStartStr
      : monthBounds.monthStartStr;
  const maxEndStr =
    weekBounds.weekEndStr > monthBounds.monthEndStr
      ? weekBounds.weekEndStr
      : monthBounds.monthEndStr;
  const minStartDate =
    weekBounds.weekStart < monthBounds.monthStart
      ? weekBounds.weekStart
      : monthBounds.monthStart;
  const maxEndDate =
    weekBounds.weekEnd > monthBounds.monthEnd
      ? weekBounds.weekEnd
      : monthBounds.monthEnd;

  const projectVisibility = buildProjectVisibilityWhere(user);

  const [projects, tasks, users, approvedLeaves] = await Promise.all([
    prisma.project.findMany({
      where: projectVisibility,
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        color: true,
        kpiNote: true,
        weeklySocialTarget: true,
        weeklyAdsTarget: true,
        weeklyImageTarget: true,
        weeklyVideoTarget: true,
        weeklyReportNotes: {
          where: { weekStart: weekBounds.weekStartStr },
          include: { author: { select: { name: true } } },
        },
      },
    }),
    prisma.task.findMany({
      where: {
        AND: [
          buildTaskVisibilityWhere(user),
          { isTrackingOnly: false },
          {
            OR: [
              { completedAt: { gte: minStartDate, lte: maxEndDate } },
              {
                completedAt: null,
                scheduledPublishAt: { gte: minStartDate, lte: maxEndDate },
              },
              {
                completedAt: null,
                scheduledPublishAt: null,
                dueAt: { gte: minStartDate, lte: maxEndDate },
              },
              {
                completedAt: null,
                scheduledPublishAt: null,
                dueAt: null,
                createdAt: { gte: minStartDate, lte: maxEndDate },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        code: true,
        title: true,
        projectId: true,
        project: { select: { id: true, slug: true, name: true, color: true } },
        assigneeId: true,
        assignees: { select: { userId: true } },
        taskType: true,
        status: true,
        quantity: true,
        revisionCount: true,
        wasLate: true,
        platform: true,
        postFormat: true,
        dueAt: true,
        scheduledPublishAt: true,
        completedAt: true,
        createdAt: true,
        dailyKpiKey: true,
        productLink: true,
        assets: {
          where: { kind: { in: ["PUBLISHED_LINK", "FINAL", "DEMO"] } },
          orderBy: { createdAt: "desc" },
          select: { kind: true, label: true, url: true },
        },
        groupDispatches: {
          where: { publishedUrl: { not: null } },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: { publishedUrl: true },
        },
      },
    }),
    prisma.user.findMany({
      where: isLeader ? { isActive: true } : { isActive: true, id: user.id },
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        title: true,
        avatarColor: true,
        pirateCharacter: true,
        departmentScope: true,
        employmentType: true,
        weeklyImageLimit: true,
        dailyVideoLimit: true,
        dailyKpiJson: true,
      },
    }),
    prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        startDate: { lte: maxEndStr },
        endDate: { gte: minStartStr },
      },
      select: {
        userId: true,
        startDate: true,
        endDate: true,
        leaveType: true,
      },
    }),
  ]);

  const projectById = new Map(
    projects.map((p) => [p.id, { id: p.id, name: p.name, color: p.color }])
  );
  for (const t of tasks) {
    if (t.project && !projectById.has(t.project.id)) {
      projectById.set(t.project.id, {
        id: t.project.id,
        name: isNoProjectSlug(t.project.slug)
          ? "Không thuộc dự án"
          : t.project.name,
        color: t.project.color,
      });
    }
  }

  // Loại bỏ tài khoản Quản trị hệ thống (Admin Meta Ecom) khỏi danh sách thành viên team;
  // vẫn giữ Marketing Leader (Hương) và tất cả thành viên kể cả người chưa có việc (0 việc).
  const teamUsers = users.filter((u) => {
    if (!isLeader) return u.id === currentUserId;
    return !isSystemAdminAccount(u);
  });
  const userNameById = new Map(users.map((u) => [u.id, u.name]));

  const normalizedProjectFilter =
    projectIdFilter && projectIdFilter !== "ALL" ? projectIdFilter : null;
  const normalizedTaskTypeFilter =
    taskTypeFilter && taskTypeFilter !== "ALL"
      ? (taskTypeFilter as TaskType)
      : null;

  function buildWorkStats(
    start: Date,
    end: Date,
    startStr: string,
    endStr: string,
    weeksMultiplier = 1
  ): WorkReportWindowData {
    let windowTasks = tasks.filter((t) => {
      const ref = t.completedAt ?? t.scheduledPublishAt ?? t.dueAt ?? t.createdAt;
      return ref >= start && ref <= end;
    });

    if (normalizedProjectFilter) {
      windowTasks = windowTasks.filter((t) => {
        if (normalizedProjectFilter === "__NO_PROJECT__") {
          return t.project ? isNoProjectSlug(t.project.slug) : false;
        }
        return t.projectId === normalizedProjectFilter;
      });
    }
    if (normalizedTaskTypeFilter) {
      windowTasks = windowTasks.filter(
        (t) => t.taskType === normalizedTaskTypeFilter
      );
    }

    const effectiveEndStr =
      startStr <= todayStr && endStr > todayStr ? todayStr : endStr;

    const filteredProjects = normalizedProjectFilter
      ? projects.filter((p) => p.id === normalizedProjectFilter)
      : projects;

    const isSocialType = (tt: TaskType) =>
      tt === "CONTENT_SOCIAL" || tt === "CONTENT_WEB";
    const isAdsType = (tt: TaskType) =>
      tt === "CONTENT_ADS" || tt === "ADS_CAMPAIGN";
    const isImageType = (tt: TaskType) => tt === "MEDIA_IMAGE";
    const isVideoType = (tt: TaskType) => tt === "MEDIA_VIDEO";
    const isOtherType = (tt: TaskType) =>
      !isSocialType(tt) && !isAdsType(tt) && !isImageType(tt) && !isVideoType(tt);

    const summarizeProjectTaskList = (list: typeof windowTasks) => {
      const doneList = list.filter((t) => COMPLETED_REPORT_STATUSES.has(t.status));
      const qtyOf = (arr: typeof windowTasks, pred?: (t: (typeof windowTasks)[number]) => boolean) =>
        arr.reduce((s, t) => (pred && !pred(t) ? s : s + Math.max(1, Number(t.quantity || 1))), 0);

      return {
        totalTasks: list.length,
        doneTasks: doneList.length,
        totalQuantity: qtyOf(list),
        doneQuantity: qtyOf(doneList),
        socialTotal: qtyOf(list, (t) => isSocialType(t.taskType)),
        socialDone: qtyOf(doneList, (t) => isSocialType(t.taskType)),
        adsTotal: qtyOf(list, (t) => isAdsType(t.taskType)),
        adsDone: qtyOf(doneList, (t) => isAdsType(t.taskType)),
        imageTotal: qtyOf(list, (t) => isImageType(t.taskType)),
        imageDone: qtyOf(doneList, (t) => isImageType(t.taskType)),
        videoTotal: qtyOf(list, (t) => isVideoType(t.taskType)),
        videoDone: qtyOf(doneList, (t) => isVideoType(t.taskType)),
        otherTotal: qtyOf(list, (t) => isOtherType(t.taskType)),
        otherDone: qtyOf(doneList, (t) => isOtherType(t.taskType)),
        onTimeCount: doneList.filter((t) => !t.wasLate).length,
        lateCount: list.filter((t) => t.wasLate).length,
      };
    };

    const byProject: WorkReportProjectRow[] = filteredProjects.map((p) => {
      const projectTasks = windowTasks.filter((t) => t.projectId === p.id);
      return {
        projectId: p.id,
        slug: p.slug,
        name: p.name,
        color: p.color,
        kpiNote: p.kpiNote,
        targets: {
          social: p.weeklySocialTarget * weeksMultiplier,
          ads: p.weeklyAdsTarget * weeksMultiplier,
          image: p.weeklyImageTarget * weeksMultiplier,
          video: p.weeklyVideoTarget * weeksMultiplier,
        },
        actuals: summarizeProjectTaskList(projectTasks),
        note: p.weeklyReportNotes[0] ?? null,
      };
    });

    // Nếu có công việc phát sinh ngoài dự án (Không thuộc dự án), đưa thêm dòng tổng hợp riêng để báo cáo không bị sót
    if (!normalizedProjectFilter || normalizedProjectFilter === "__NO_PROJECT__") {
      const visibleProjectIdSet = new Set(projects.map((p) => p.id));
      const noProjectTasks = windowTasks.filter(
        (t) =>
          (t.project && isNoProjectSlug(t.project.slug)) ||
          !visibleProjectIdSet.has(t.projectId)
      );
      if (noProjectTasks.length > 0) {
        byProject.push({
          projectId: "__NO_PROJECT__",
          slug: "__no-project__",
          name: "Không thuộc dự án (Việc ngoài)",
          color: "#64748b",
          kpiNote: "Các đầu việc giao riêng / sự kiện ngoài hải đồ dự án",
          targets: { social: 0, ads: 0, image: 0, video: 0 },
          actuals: summarizeProjectTaskList(noProjectTasks),
          note: null,
        });
      }
    }

    const rawByMember: WorkReportMemberRow[] = teamUsers.map((u) => {
      const memberTasks = windowTasks.filter(
        (t) =>
          t.assigneeId === u.id || t.assignees.some((a) => a.userId === u.id)
      );
      const doneTasks = memberTasks.filter((t) =>
        COMPLETED_REPORT_STATUSES.has(t.status)
      );
      const onTimeCount = doneTasks.filter((t) => !t.wasLate).length;
      const lateCount = memberTasks.filter((t) => t.wasLate).length;
      const totalQty = doneTasks.reduce((s, t) => s + t.quantity, 0);
      const totalRevisions = memberTasks.reduce(
        (s, t) => s + t.revisionCount,
        0
      );
      const breakdown = buildMemberWorkBreakdown(
        memberTasks,
        projectById,
        origin
      );
      const memberLeaves = approvedLeaves.filter((lv) => lv.userId === u.id);
      const kpiWorkingDays = countKpiWorkingDays(
        startStr,
        effectiveEndStr,
        memberLeaves
      );
      const effectiveKpi = resolveEffectiveDailyKpi(u);
      const scaledKpiItems = effectiveKpi.items.map((item) => ({
        ...item,
        target: Math.max(0, Math.round(item.target * kpiWorkingDays)),
      }));
      const kpiProgress = computeDailyKpiProgress(
        scaledKpiItems,
        memberTasks.map((mt) => ({
          id: mt.id,
          taskType: mt.taskType,
          status: mt.status,
          quantity: mt.quantity,
          dailyKpiKey: mt.dailyKpiKey,
        }))
      );

      return {
        userId: u.id,
        name: u.name,
        title: u.title,
        departmentScope: u.departmentScope,
        avatarColor: u.avatarColor,
        pirateCharacter: u.pirateCharacter,
        assignedCount: memberTasks.length,
        completedCount: doneTasks.length,
        activeCount: memberTasks.length - doneTasks.length,
        onTimeCount,
        lateCount,
        onTimeRate:
          doneTasks.length > 0
            ? Math.round((onTimeCount / doneTasks.length) * 100)
            : 100,
        dailyKpiTargetSummary: summarizeDailyKpiText(effectiveKpi.items),
        kpiWorkingDays,
        kpiExpectedQty: kpiProgress.totalTarget,
        kpiDoneQty: kpiProgress.totalDone,
        kpiCompletionRate:
          kpiProgress.totalTarget > 0 ? kpiProgress.donePercent : 0,
        totalQuantity: totalQty,
        assignedQuantity: breakdown.assignedQuantity,
        completedQuantity: breakdown.completedQuantity,
        natureGroups: breakdown.natureGroups,
        detailedTasks: breakdown.detailedTasks,
        revisionTotal: totalRevisions,
      };
    });

    const byMember = sortMembersByWorkload(rawByMember);

    let projectTasks: ProjectDetailedTaskRow[] | undefined;
    if (includeProjectTasks) {
      const sortedWindowTasks = [...windowTasks].sort((a, b) => {
        const ta = new Date(
          a.completedAt ?? a.scheduledPublishAt ?? a.dueAt ?? a.createdAt
        ).getTime();
        const tb = new Date(
          b.completedAt ?? b.scheduledPublishAt ?? b.dueAt ?? b.createdAt
        ).getTime();
        return tb - ta;
      });
      projectTasks = sortedWindowTasks.map((t) => {
        const meta = TASK_NATURE_META[t.taskType] ?? {
          label: "Công việc khác",
          shortLabel: "Khác",
          unit: "việc",
          bucket: "others" as const,
        };
        const isDone = COMPLETED_REPORT_STATUSES.has(t.status);
        const qty = Math.max(1, Number(t.quantity || 1));
        const proj = projectById.get(t.projectId);
        const refDate =
          t.completedAt ?? t.scheduledPublishAt ?? t.dueAt ?? t.createdAt;
        const dueSource = t.dueAt ?? t.scheduledPublishAt;
        const resolvedLink = resolveBestTaskOutputLink(t, origin);

        const assigneeIdSet = new Set<string>();
        if (t.assigneeId) assigneeIdSet.add(t.assigneeId);
        for (const a of t.assignees) assigneeIdSet.add(a.userId);
        const assigneeNames = Array.from(assigneeIdSet)
          .map((id) => userNameById.get(id))
          .filter((n): n is string => Boolean(n) && !isSystemAdminAccount({ name: n }));

        return {
          id: t.id,
          code: t.code,
          title: t.title,
          taskType: t.taskType,
          natureLabel: meta.label,
          unit: meta.unit,
          status: t.status,
          quantity: qty,
          completedQuantity: isDone ? qty : 0,
          projectId: t.projectId,
          projectName: proj?.name ?? "Không thuộc dự án",
          projectColor: proj?.color ?? "#64748b",
          assigneeNames,
          dateStr: getVnDateString(new Date(refDate)),
          dueDateStr: dueSource ? getVnDateString(new Date(dueSource)) : null,
          wasLate: t.wasLate,
          revisionCount: t.revisionCount ?? 0,
          outputLink: resolvedLink?.url ?? null,
          outputLinkLabel: resolvedLink?.label ?? null,
        };
      });
    }

    return { byProject, byMember, projectTasks };
  }

  return {
    weekStart: weekBounds.weekStartStr,
    weekEnd: weekBounds.weekEndStr,
    monthKey: monthBounds.monthKey,
    monthStart: monthBounds.monthStartStr,
    monthEnd: monthBounds.monthEndStr,
    weekly: buildWorkStats(
      weekBounds.weekStart,
      weekBounds.weekEnd,
      weekBounds.weekStartStr,
      weekBounds.weekEndStr,
      1
    ),
    monthly: buildWorkStats(
      monthBounds.monthStart,
      monthBounds.monthEnd,
      monthBounds.monthStartStr,
      monthBounds.monthEndStr,
      4
    ),
  };
}
