import { getVnDateString } from "@/lib/dates";
import type { TaskStatus, TaskType } from "@/generated/prisma/client";

export const COMPLETED_REPORT_STATUSES = new Set<string>([
  "APPROVED_FINAL",
  "PUBLISHED",
  "DONE",
]);

export const TASK_NATURE_META: Record<
  TaskType,
  { label: string; shortLabel: string; unit: string; bucket: "posts" | "images" | "videos" | "others" }
> = {
  CONTENT_SOCIAL: { label: "Viết bài Social", shortLabel: "Bài Social", unit: "bài", bucket: "posts" },
  CONTENT_ADS: { label: "Content Ads", shortLabel: "Content Ads", unit: "bài", bucket: "posts" },
  CONTENT_WEB: { label: "Bài Website / SEO", shortLabel: "Bài Web/SEO", unit: "bài", bucket: "posts" },
  MEDIA_IMAGE: { label: "Thiết kế Ảnh", shortLabel: "Thiết kế Ảnh", unit: "ảnh", bucket: "images" },
  MEDIA_VIDEO: { label: "Quay / Dựng Video", shortLabel: "Video", unit: "video", bucket: "videos" },
  WEB_SEO: { label: "Kỹ thuật Web / SEO", shortLabel: "Web / SEO", unit: "việc", bucket: "others" },
  ADS_CAMPAIGN: { label: "Chạy Ads / Tối ưu", shortLabel: "Chạy Ads", unit: "chiến dịch", bucket: "others" },
  SEEDING_SUPPORT: { label: "Seeding / Đăng Group", shortLabel: "Seeding", unit: "lượt", bucket: "others" },
  OTHER: { label: "Việc ngoài / Sự kiện", shortLabel: "Việc ngoài", unit: "việc", bucket: "others" },
};

export const REPORT_STATUS_META: Record<
  TaskStatus,
  {
    label: string;
    excelFill: string;
    excelFont: string;
    tone: "done" | "review" | "revision" | "progress" | "draft";
  }
> = {
  DRAFT: {
    label: "Chưa làm",
    excelFill: "FFF1F5F9",
    excelFont: "FF475569",
    tone: "draft",
  },
  BRIEF_REVIEW: {
    label: "Chờ duyệt Brief",
    excelFill: "FFFFEDD5",
    excelFont: "FF9A3412",
    tone: "review",
  },
  IN_PROGRESS: {
    label: "Đang làm",
    excelFill: "FFE0F2FE",
    excelFont: "FF0369A1",
    tone: "progress",
  },
  REQUESTER_REVIEW: {
    label: "Chờ Order check",
    excelFill: "FFCFFAFE",
    excelFont: "FF155E75",
    tone: "review",
  },
  WAITING_APPROVAL: {
    label: "Chờ Leader duyệt",
    excelFill: "FFEDE9FE",
    excelFont: "FF5B21B6",
    tone: "review",
  },
  REVISION_NEEDED: {
    label: "Cần sửa",
    excelFill: "FFFFE4E6",
    excelFont: "FFBE123C",
    tone: "revision",
  },
  APPROVED_FINAL: {
    label: "Đã duyệt",
    excelFill: "FFD1FAE5",
    excelFont: "FF047857",
    tone: "done",
  },
  PUBLISHED: {
    label: "Đã đăng",
    excelFill: "FFCCFBF1",
    excelFont: "FF0F766E",
    tone: "done",
  },
  DONE: {
    label: "Đã xong",
    excelFill: "FFDCFCE7",
    excelFont: "FF15803D",
    tone: "done",
  },
};

/**
 * Nhận diện tài khoản Quản trị hệ thống (Admin Meta Ecom) để loại khỏi danh sách khối lượng team & file xuất.
 * Giữ lại hoàn toàn tài khoản Marketing Leader thực tế (VD: Hương) và toàn bộ nhân sự trong team.
 */
export function isSystemAdminAccount(u: {
  id?: string | null;
  email?: string | null;
  name?: string | null;
  title?: string | null;
}): boolean {
  const id = (u.id || "").toLowerCase().trim();
  const email = (u.email || "").toLowerCase().trim();
  const name = (u.name || "").toLowerCase().trim();
  const title = (u.title || "").toLowerCase().trim();
  if (id === "admin-metaecom-root") return true;
  if (email === "admin@metaecom.vn" || email.startsWith("admin@")) return true;
  if (name === "admin" || name.startsWith("admin ")) return true;
  if (title.includes("quản trị viên hệ thống")) return true;
  return false;
}

export function getShortProjectLabel(name: string): string {
  const cleaned = name
    .replace(/^\[[^\]]+\]\s*/i, "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || name.trim();
}

export function formatDateVnShort(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function normalizeClickableUrl(
  rawUrl: string | null | undefined,
  origin?: string
): string | null {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) {
    return origin ? `${origin.replace(/\/$/, "")}${trimmed}` : trimmed;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export interface TaskAssetLinkLite {
  kind: string;
  label: string;
  url: string;
}

export interface ResolvedTaskOutputLink {
  url: string;
  label: string;
}

export function resolveBestTaskOutputLink(
  task: {
    productLink?: string | null;
    assets?: TaskAssetLinkLite[] | null;
    groupDispatches?: Array<{ publishedUrl?: string | null }> | null;
  },
  origin?: string
): ResolvedTaskOutputLink | null {
  const productUrl = normalizeClickableUrl(task.productLink, origin);
  if (productUrl) {
    return { url: productUrl, label: "Link bài / SP" };
  }

  const assets = task.assets ?? [];
  const priorityKinds: Array<{ kind: string; fallbackLabel: string }> = [
    { kind: "PUBLISHED_LINK", fallbackLabel: "Link bài đã đăng" },
    { kind: "FINAL", fallbackLabel: "Link sản phẩm Final" },
    { kind: "DEMO", fallbackLabel: "Link bản Demo" },
  ];

  for (const { kind, fallbackLabel } of priorityKinds) {
    const matching = assets.filter((a) => a.kind === kind && a.url?.trim());
    if (matching.length === 0) continue;
    // Ưu tiên link ngoài (http/https) trước link nội bộ (/api/assets/...)
    const external = matching.find((a) => /^https?:\/\//i.test(a.url.trim()));
    const chosen = external ?? matching[0];
    const normalized = normalizeClickableUrl(chosen.url, origin);
    if (normalized) {
      return {
        url: normalized,
        label: chosen.label?.trim() || fallbackLabel,
      };
    }
  }

  const groupUrl = (task.groupDispatches ?? [])
    .map((d) => normalizeClickableUrl(d.publishedUrl, origin))
    .find((u): u is string => Boolean(u));
  if (groupUrl) {
    return { url: groupUrl, label: "Link bài Group" };
  }

  return null;
}

export interface ReportSourceTask {
  id: string;
  code: string;
  title: string;
  projectId: string;
  assigneeId: string | null;
  taskType: TaskType;
  status: TaskStatus;
  quantity: number;
  revisionCount: number;
  wasLate: boolean;
  platform: string;
  postFormat: string | null;
  dueAt: Date | null;
  scheduledPublishAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  productLink?: string | null;
  assets?: TaskAssetLinkLite[];
  groupDispatches?: Array<{ publishedUrl: string | null }>;
}

export interface MemberMergedWorkItem {
  mergeKey: string;
  title: string;
  taskType: TaskType;
  natureLabel: string;
  unit: string;
  taskCount: number;
  completedCount: number;
  totalQuantity: number;
  completedQuantity: number;
  projectIds: string[];
  projectNames: string[];
  codes: string[];
  latestStatus: TaskStatus;
  dueDateStr: string | null;
  wasLate: boolean;
  outputLink: string | null;
  outputLinkLabel: string | null;
}

export interface MemberNatureGroup {
  taskType: TaskType;
  natureLabel: string;
  unit: string;
  taskCount: number;
  completedTaskCount: number;
  totalQuantity: number;
  completedQuantity: number;
  mergedItems: MemberMergedWorkItem[];
}

export interface MemberDetailedTaskRow {
  id: string;
  code: string;
  title: string;
  taskType: TaskType;
  natureLabel: string;
  unit: string;
  status: TaskStatus;
  quantity: number;
  completedQuantity: number;
  projectId: string;
  projectName: string;
  projectColor: string;
  platform: string;
  postFormat: string | null;
  dateStr: string;
  dueDateStr: string | null;
  wasLate: boolean;
  revisionCount: number;
  outputLink: string | null;
  outputLinkLabel: string | null;
}

export interface ProjectDetailedTaskRow {
  id: string;
  code: string;
  title: string;
  taskType: TaskType;
  natureLabel: string;
  unit: string;
  status: TaskStatus;
  quantity: number;
  completedQuantity: number;
  projectId: string;
  projectName: string;
  projectColor: string;
  assigneeNames: string[];
  dateStr: string;
  dueDateStr: string | null;
  wasLate: boolean;
  revisionCount: number;
  outputLink: string | null;
  outputLinkLabel: string | null;
}

function normalizeTitleKey(title: string): string {
  return title
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function buildMemberWorkBreakdown(
  memberTasks: ReportSourceTask[],
  projectById: Map<string, { id: string; name: string; color: string }>,
  origin?: string
): {
  natureGroups: MemberNatureGroup[];
  detailedTasks: MemberDetailedTaskRow[];
  assignedQuantity: number;
  completedQuantity: number;
} {
  const detailedTasks: MemberDetailedTaskRow[] = [];
  const natureMap = new Map<
    TaskType,
    {
      taskType: TaskType;
      natureLabel: string;
      unit: string;
      taskCount: number;
      completedTaskCount: number;
      totalQuantity: number;
      completedQuantity: number;
      mergedMap: Map<string, MemberMergedWorkItem>;
    }
  >();

  let assignedQuantity = 0;
  let completedQuantity = 0;

  const sortedTasks = [...memberTasks].sort((a, b) => {
    const ta = new Date(
      a.completedAt ?? a.scheduledPublishAt ?? a.dueAt ?? a.createdAt
    ).getTime();
    const tb = new Date(
      b.completedAt ?? b.scheduledPublishAt ?? b.dueAt ?? b.createdAt
    ).getTime();
    return tb - ta;
  });

  for (const t of sortedTasks) {
    const meta = TASK_NATURE_META[t.taskType] ?? {
      label: "Công việc khác",
      shortLabel: "Khác",
      unit: "việc",
      bucket: "others" as const,
    };
    const isDone = COMPLETED_REPORT_STATUSES.has(t.status);
    const qty = Math.max(1, Number(t.quantity || 1));
    const doneQty = isDone ? qty : 0;
    const proj = projectById.get(t.projectId);
    const projectName = proj?.name ?? "Dự án";
    const projectColor = proj?.color ?? "#64748b";
    const refDate = t.completedAt ?? t.scheduledPublishAt ?? t.dueAt ?? t.createdAt;
    const dateStr = getVnDateString(new Date(refDate));
    const dueSource = t.dueAt ?? t.scheduledPublishAt;
    const dueDateStr = dueSource ? getVnDateString(new Date(dueSource)) : null;
    const resolvedLink = resolveBestTaskOutputLink(t, origin);

    assignedQuantity += qty;
    completedQuantity += doneQty;

    detailedTasks.push({
      id: t.id,
      code: t.code,
      title: t.title,
      taskType: t.taskType,
      natureLabel: meta.label,
      unit: meta.unit,
      status: t.status,
      quantity: qty,
      completedQuantity: doneQty,
      projectId: t.projectId,
      projectName,
      projectColor,
      platform: t.platform,
      postFormat: t.postFormat,
      dateStr,
      dueDateStr,
      wasLate: t.wasLate,
      revisionCount: t.revisionCount ?? 0,
      outputLink: resolvedLink?.url ?? null,
      outputLinkLabel: resolvedLink?.label ?? null,
    });

    let group = natureMap.get(t.taskType);
    if (!group) {
      group = {
        taskType: t.taskType,
        natureLabel: meta.label,
        unit: meta.unit,
        taskCount: 0,
        completedTaskCount: 0,
        totalQuantity: 0,
        completedQuantity: 0,
        mergedMap: new Map(),
      };
      natureMap.set(t.taskType, group);
    }

    group.taskCount += 1;
    if (isDone) group.completedTaskCount += 1;
    group.totalQuantity += qty;
    group.completedQuantity += doneQty;

    const normTitle = normalizeTitleKey(t.title);
    const mergeKey = `${t.taskType}::${normTitle}`;
    const existingMerged = group.mergedMap.get(mergeKey);
    if (!existingMerged) {
      group.mergedMap.set(mergeKey, {
        mergeKey,
        title: t.title.trim(),
        taskType: t.taskType,
        natureLabel: meta.label,
        unit: meta.unit,
        taskCount: 1,
        completedCount: isDone ? 1 : 0,
        totalQuantity: qty,
        completedQuantity: doneQty,
        projectIds: [t.projectId],
        projectNames: [projectName],
        codes: [t.code],
        latestStatus: t.status,
        dueDateStr,
        wasLate: t.wasLate,
        outputLink: resolvedLink?.url ?? null,
        outputLinkLabel: resolvedLink?.label ?? null,
      });
    } else {
      existingMerged.taskCount += 1;
      if (isDone) existingMerged.completedCount += 1;
      existingMerged.totalQuantity += qty;
      existingMerged.completedQuantity += doneQty;
      if (!existingMerged.projectIds.includes(t.projectId)) {
        existingMerged.projectIds.push(t.projectId);
      }
      if (!existingMerged.projectNames.includes(projectName)) {
        existingMerged.projectNames.push(projectName);
      }
      existingMerged.codes.push(t.code);
      if (t.wasLate) existingMerged.wasLate = true;
      if (!existingMerged.outputLink && resolvedLink) {
        existingMerged.outputLink = resolvedLink.url;
        existingMerged.outputLinkLabel = resolvedLink.label;
      }
    }
  }

  const natureGroups: MemberNatureGroup[] = Array.from(natureMap.values())
    .map((g) => ({
      taskType: g.taskType,
      natureLabel: g.natureLabel,
      unit: g.unit,
      taskCount: g.taskCount,
      completedTaskCount: g.completedTaskCount,
      totalQuantity: g.totalQuantity,
      completedQuantity: g.completedQuantity,
      mergedItems: Array.from(g.mergedMap.values()).sort(
        (a, b) => b.totalQuantity - a.totalQuantity || b.taskCount - a.taskCount
      ),
    }))
    .sort(
      (a, b) => b.totalQuantity - a.totalQuantity || b.taskCount - a.taskCount
    );

  return {
    natureGroups,
    detailedTasks,
    assignedQuantity,
    completedQuantity,
  };
}

export function rebuildNatureGroupsFromDetailedTasks(
  detailedTasks: MemberDetailedTaskRow[]
): MemberNatureGroup[] {
  const natureMap = new Map<
    TaskType,
    {
      taskType: TaskType;
      natureLabel: string;
      unit: string;
      taskCount: number;
      completedTaskCount: number;
      totalQuantity: number;
      completedQuantity: number;
      mergedMap: Map<string, MemberMergedWorkItem>;
    }
  >();

  for (const t of detailedTasks) {
    const isDone = COMPLETED_REPORT_STATUSES.has(t.status);
    let group = natureMap.get(t.taskType);
    if (!group) {
      group = {
        taskType: t.taskType,
        natureLabel: t.natureLabel,
        unit: t.unit,
        taskCount: 0,
        completedTaskCount: 0,
        totalQuantity: 0,
        completedQuantity: 0,
        mergedMap: new Map(),
      };
      natureMap.set(t.taskType, group);
    }

    group.taskCount += 1;
    if (isDone) group.completedTaskCount += 1;
    group.totalQuantity += t.quantity;
    group.completedQuantity += t.completedQuantity;

    const normTitle = normalizeTitleKey(t.title);
    const mergeKey = `${t.taskType}::${normTitle}`;
    const existing = group.mergedMap.get(mergeKey);
    if (!existing) {
      group.mergedMap.set(mergeKey, {
        mergeKey,
        title: t.title.trim(),
        taskType: t.taskType,
        natureLabel: t.natureLabel,
        unit: t.unit,
        taskCount: 1,
        completedCount: isDone ? 1 : 0,
        totalQuantity: t.quantity,
        completedQuantity: t.completedQuantity,
        projectIds: [t.projectId],
        projectNames: [t.projectName],
        codes: [t.code],
        latestStatus: t.status,
        dueDateStr: t.dueDateStr,
        wasLate: t.wasLate,
        outputLink: t.outputLink,
        outputLinkLabel: t.outputLinkLabel,
      });
    } else {
      existing.taskCount += 1;
      if (isDone) existing.completedCount += 1;
      existing.totalQuantity += t.quantity;
      existing.completedQuantity += t.completedQuantity;
      if (!existing.projectIds.includes(t.projectId)) {
        existing.projectIds.push(t.projectId);
      }
      if (!existing.projectNames.includes(t.projectName)) {
        existing.projectNames.push(t.projectName);
      }
      existing.codes.push(t.code);
      if (t.wasLate) existing.wasLate = true;
      if (!existing.outputLink && t.outputLink) {
        existing.outputLink = t.outputLink;
        existing.outputLinkLabel = t.outputLinkLabel;
      }
    }
  }

  return Array.from(natureMap.values())
    .map((g) => ({
      taskType: g.taskType,
      natureLabel: g.natureLabel,
      unit: g.unit,
      taskCount: g.taskCount,
      completedTaskCount: g.completedTaskCount,
      totalQuantity: g.totalQuantity,
      completedQuantity: g.completedQuantity,
      mergedItems: Array.from(g.mergedMap.values()).sort(
        (a, b) => b.totalQuantity - a.totalQuantity || b.taskCount - a.taskCount
      ),
    }))
    .sort(
      (a, b) => b.totalQuantity - a.totalQuantity || b.taskCount - a.taskCount
    );
}

export interface SortableMemberMetrics {
  name: string;
  assignedCount: number;
  completedCount: number;
  assignedQuantity?: number;
  completedQuantity?: number;
  totalQuantity: number;
}

export function sortMembersByWorkload<T extends SortableMemberMetrics>(
  members: T[]
): T[] {
  return [...members].sort((a, b) => {
    const aHas = a.assignedCount > 0 ? 1 : 0;
    const bHas = b.assignedCount > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;

    const aQty = a.assignedQuantity ?? a.totalQuantity;
    const bQty = b.assignedQuantity ?? b.totalQuantity;
    if (aQty !== bQty) return bQty - aQty;
    if (a.assignedCount !== b.assignedCount) {
      return b.assignedCount - a.assignedCount;
    }
    const aDone = a.completedQuantity ?? a.totalQuantity;
    const bDone = b.completedQuantity ?? b.totalQuantity;
    if (aDone !== bDone) return bDone - aDone;
    return a.name.localeCompare(b.name, "vi");
  });
}

export interface TeamProductionBucket {
  key: "posts" | "images" | "videos" | "others";
  label: string;
  unit: string;
  totalQty: number;
  doneQty: number;
  taskCount: number;
  doneTaskCount: number;
}

export interface TeamWorkloadSummary {
  totalMembers: number;
  activeMembers: number;
  totalTasks: number;
  doneTasks: number;
  activeTasks: number;
  completionRate: number;
  totalQuantity: number;
  doneQuantity: number;
  quantityRate: number;
  onTimeCount: number;
  lateCount: number;
  onTimeRate: number | null;
  revisionTotal: number;
  hasCoAssignedDuplicates: boolean;
  buckets: Record<"posts" | "images" | "videos" | "others", TeamProductionBucket>;
}

export function computeTeamWorkloadSummary(
  members: Array<{
    assignedCount: number;
    completedCount: number;
    onTimeCount: number;
    lateCount: number;
    revisionTotal: number;
    assignedQuantity?: number;
    completedQuantity?: number;
    totalQuantity: number;
    detailedTasks?: MemberDetailedTaskRow[];
  }>
): TeamWorkloadSummary {
  const buckets: Record<"posts" | "images" | "videos" | "others", TeamProductionBucket> = {
    posts: { key: "posts", label: "Bài viết", unit: "bài", totalQty: 0, doneQty: 0, taskCount: 0, doneTaskCount: 0 },
    images: { key: "images", label: "Ảnh thiết kế", unit: "ảnh", totalQty: 0, doneQty: 0, taskCount: 0, doneTaskCount: 0 },
    videos: { key: "videos", label: "Video", unit: "video", totalQty: 0, doneQty: 0, taskCount: 0, doneTaskCount: 0 },
    others: { key: "others", label: "Việc khác / Seeding", unit: "việc", totalQty: 0, doneQty: 0, taskCount: 0, doneTaskCount: 0 },
  };

  const uniqueTaskMap = new Map<string, MemberDetailedTaskRow>();
  let rawTaskAppearances = 0;

  for (const m of members) {
    for (const t of m.detailedTasks ?? []) {
      rawTaskAppearances += 1;
      if (!uniqueTaskMap.has(t.id)) {
        uniqueTaskMap.set(t.id, t);
      }
    }
  }

  const hasCoAssignedDuplicates = rawTaskAppearances > uniqueTaskMap.size;

  let totalTasks = 0;
  let doneTasks = 0;
  let totalQuantity = 0;
  let doneQuantity = 0;
  let onTimeCount = 0;
  let lateCount = 0;
  let revisionTotal = 0;

  if (uniqueTaskMap.size > 0) {
    for (const t of uniqueTaskMap.values()) {
      const isDone = COMPLETED_REPORT_STATUSES.has(t.status);
      const bucketKey = TASK_NATURE_META[t.taskType]?.bucket ?? "others";
      const bucket = buckets[bucketKey];
      bucket.taskCount += 1;
      bucket.totalQty += t.quantity;
      if (isDone) {
        bucket.doneTaskCount += 1;
        bucket.doneQty += t.completedQuantity;
      }

      totalTasks += 1;
      totalQuantity += t.quantity;
      if (isDone) {
        doneTasks += 1;
        doneQuantity += t.completedQuantity;
        if (!t.wasLate) onTimeCount += 1;
      }
      if (t.wasLate) lateCount += 1;
      revisionTotal += t.revisionCount ?? 0;
    }
  } else {
    for (const m of members) {
      totalTasks += m.assignedCount;
      doneTasks += m.completedCount;
      totalQuantity += m.assignedQuantity ?? m.totalQuantity;
      doneQuantity += m.completedQuantity ?? m.totalQuantity;
      onTimeCount += m.onTimeCount;
      lateCount += m.lateCount;
      revisionTotal += m.revisionTotal;
    }
  }

  return {
    totalMembers: members.length,
    activeMembers: members.filter((m) => m.assignedCount > 0).length,
    totalTasks,
    doneTasks,
    activeTasks: Math.max(0, totalTasks - doneTasks),
    completionRate: totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
    totalQuantity,
    doneQuantity,
    quantityRate: totalQuantity > 0 ? Math.round((doneQuantity / totalQuantity) * 100) : 0,
    onTimeCount,
    lateCount,
    onTimeRate: doneTasks > 0 ? Math.round((onTimeCount / doneTasks) * 100) : null,
    revisionTotal,
    hasCoAssignedDuplicates,
    buckets,
  };
}

export function formatMemberNatureBreakdownLine(
  natureGroups?: MemberNatureGroup[]
): string {
  if (!natureGroups || natureGroups.length === 0) return "Chưa có việc";
  return natureGroups
    .map((g) => `${g.completedQuantity}/${g.totalQuantity} ${g.unit}`)
    .join(" · ");
}

export function formatMemberDetailedNatureLine(
  natureGroups?: MemberNatureGroup[]
): string {
  if (!natureGroups || natureGroups.length === 0) return "Chưa có công việc trong kỳ";
  return natureGroups
    .map(
      (g) =>
        `${g.natureLabel}: ${g.completedQuantity}/${g.totalQuantity} ${g.unit}`
    )
    .join(" | ");
}

export function buildWorkReportChatSummary(params: {
  period: "WEEKLY" | "MONTHLY";
  periodLabel: string;
  filterLabel?: string;
  members: Array<{
    name: string;
    assignedCount: number;
    completedCount: number;
    assignedQuantity?: number;
    completedQuantity?: number;
    totalQuantity: number;
    onTimeCount: number;
    lateCount: number;
    onTimeRate: number;
    revisionTotal: number;
    natureGroups?: MemberNatureGroup[];
    detailedTasks?: MemberDetailedTaskRow[];
  }>;
  projects: Array<{
    name: string;
    targets: { social: number; ads: number; image: number; video: number };
    actuals: {
      totalTasks: number;
      doneTasks: number;
      totalQuantity?: number;
      doneQuantity?: number;
      socialTotal?: number;
      socialDone: number;
      adsTotal?: number;
      adsDone: number;
      imageTotal?: number;
      imageDone: number;
      videoTotal?: number;
      videoDone: number;
      otherTotal?: number;
      otherDone?: number;
      onTimeCount?: number;
      lateCount?: number;
    };
  }>;
}): string {
  const summary = computeTeamWorkloadSummary(params.members);
  const titlePrefix =
    params.period === "WEEKLY" ? "BÁO CÁO CÔNG VIỆC TUẦN" : "BÁO CÁO CÔNG VIỆC THÁNG";

  const lines: string[] = [
    `📊 ${titlePrefix} (${params.periodLabel})`,
  ];
  if (params.filterLabel) {
    lines.push(`🔎 Bộ lọc: ${params.filterLabel}`);
  }

  const bucketParts: string[] = [];
  if (summary.buckets.posts.totalQty > 0) {
    bucketParts.push(
      `${summary.buckets.posts.doneQty}/${summary.buckets.posts.totalQty} bài viết`
    );
  }
  if (summary.buckets.images.totalQty > 0) {
    bucketParts.push(
      `${summary.buckets.images.doneQty}/${summary.buckets.images.totalQty} ảnh`
    );
  }
  if (summary.buckets.videos.totalQty > 0) {
    bucketParts.push(
      `${summary.buckets.videos.doneQty}/${summary.buckets.videos.totalQty} video`
    );
  }
  if (summary.buckets.others.totalQty > 0) {
    bucketParts.push(
      `${summary.buckets.others.doneQty}/${summary.buckets.others.totalQty} việc khác`
    );
  }

  lines.push(
    `• Tổng sản lượng: ${bucketParts.length > 0 ? bucketParts.join(" · ") : "Chưa có đầu việc"}`
  );
  lines.push(
    `• Tiến độ chung: ${summary.doneTasks}/${summary.totalTasks} đầu việc (${summary.completionRate}%)${
      summary.onTimeRate !== null ? ` · Đúng hạn: ${summary.onTimeRate}%` : ""
    }${summary.lateCount > 0 ? ` · Trễ hạn: ${summary.lateCount}` : ""}`
  );

  const sorted = sortMembersByWorkload(params.members);
  const withWork = sorted.filter((m) => m.assignedCount > 0);
  const withoutWork = sorted.filter((m) => m.assignedCount === 0);

  if (withWork.length > 0) {
    lines.push("");
    lines.push("👥 KHỐI LƯỢNG THEO THÀNH VIÊN:");
    for (const m of withWork) {
      const assignedQty = m.assignedQuantity ?? m.totalQuantity;
      const doneQty = m.completedQuantity ?? m.totalQuantity;
      const pct = assignedQty > 0 ? Math.round((doneQty / assignedQty) * 100) : 0;
      const detail = formatMemberNatureBreakdownLine(m.natureGroups);
      const lateBadge = m.lateCount > 0 ? ` · trễ ${m.lateCount}` : "";
      lines.push(`- ${m.name}: ${detail} (${pct}%${lateBadge})`);
    }
  }

  if (withoutWork.length > 0) {
    lines.push(
      `- Chưa có đầu việc kỳ này: ${withoutWork.map((m) => m.name).join(", ")}`
    );
  }

  const activeProjects = params.projects.filter(
    (p) =>
      p.actuals.totalTasks > 0 ||
      p.targets.social + p.targets.ads + p.targets.image + p.targets.video > 0
  );
  if (activeProjects.length > 0) {
    lines.push("");
    lines.push("🎯 KHỐI LƯỢNG & TIẾN ĐỘ THEO DỰ ÁN:");
    for (const p of activeProjects) {
      const targetSum =
        p.targets.social + p.targets.ads + p.targets.image + p.targets.video;
      const actualSum =
        p.actuals.socialDone +
        p.actuals.adsDone +
        p.actuals.imageDone +
        p.actuals.videoDone;
      const totalQty =
        p.actuals.totalQuantity ??
        (p.actuals.socialTotal ?? p.actuals.socialDone) +
          (p.actuals.adsTotal ?? p.actuals.adsDone) +
          (p.actuals.imageTotal ?? p.actuals.imageDone) +
          (p.actuals.videoTotal ?? p.actuals.videoDone) +
          (p.actuals.otherTotal ?? 0);
      const doneQty =
        p.actuals.doneQuantity ??
        actualSum + (p.actuals.otherDone ?? 0);
      const pct =
        targetSum > 0
          ? Math.min(100, Math.round((actualSum / targetSum) * 100))
          : totalQty > 0
            ? Math.round((doneQty / totalQty) * 100)
            : p.actuals.totalTasks > 0
              ? Math.round((p.actuals.doneTasks / p.actuals.totalTasks) * 100)
              : 0;

      const parts: string[] = [];
      const socialDen = p.targets.social || p.actuals.socialTotal || 0;
      const adsDen = p.targets.ads || p.actuals.adsTotal || 0;
      const imageDen = p.targets.image || p.actuals.imageTotal || 0;
      const videoDen = p.targets.video || p.actuals.videoTotal || 0;
      const otherDen = p.actuals.otherTotal || 0;
      if (socialDen > 0) parts.push(`${p.actuals.socialDone}/${socialDen} bài`);
      if (adsDen > 0) parts.push(`${p.actuals.adsDone}/${adsDen} ads`);
      if (imageDen > 0) parts.push(`${p.actuals.imageDone}/${imageDen} ảnh`);
      if (videoDen > 0) parts.push(`${p.actuals.videoDone}/${videoDen} video`);
      if (otherDen > 0) parts.push(`${p.actuals.otherDone ?? 0}/${otherDen} khác`);

      const lateNote =
        (p.actuals.lateCount ?? 0) > 0 ? ` · trễ ${p.actuals.lateCount}` : "";
      const summaryDetail =
        parts.length > 0
          ? `${parts.join(" · ")} (${pct}%${lateNote})`
          : `${p.actuals.doneTasks}/${p.actuals.totalTasks} việc (${pct}%${lateNote})`;
      lines.push(`- ${p.name}: ${summaryDetail}`);
    }
  }

  return lines.join("\n");
}
