import { PRIORITY_META, TASK_STATUS_META, TASK_TYPE_META } from "@/lib/constants";
import type { TaskPriority, TaskStatus, TaskType } from "@/generated/prisma/client";

const TRACKING_STATUS_META: Record<
  string,
  { label: string; colorClass: string }
> = {
  DRAFT: {
    label: "Chưa làm",
    colorClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  IN_PROGRESS: {
    label: "Đang làm",
    colorClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  DONE: {
    label: "Đã làm",
    colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  PUBLISHED: {
    label: "Đã làm",
    colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  APPROVED_FINAL: {
    label: "Đã làm",
    colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

const MEDIA_STATUS_META: Record<
  string,
  { label: string; colorClass: string }
> = {
  DRAFT: {
    label: "Chưa làm",
    colorClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  BRIEF_REVIEW: {
    label: "Chờ duyệt Brief",
    colorClass: "bg-orange-50 text-orange-800 border-orange-200",
  },
  IN_PROGRESS: {
    label: "Đang làm",
    colorClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  REVISION_NEEDED: {
    label: "Cần sửa",
    colorClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  REQUESTER_REVIEW: {
    label: "Chờ người Order check",
    colorClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
  WAITING_APPROVAL: {
    label: "Chờ duyệt",
    colorClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
  APPROVED_FINAL: {
    label: "Đã duyệt",
    colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  PUBLISHED: {
    label: "Đã xong",
    colorClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
  DONE: {
    label: "Đã xong",
    colorClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
};

export function TaskStatusBadge({
  status,
  isTrackingOnly = false,
  mediaMode = false,
}: {
  status: TaskStatus;
  isTrackingOnly?: boolean;
  mediaMode?: boolean;
}) {
  const meta = isTrackingOnly
    ? TRACKING_STATUS_META[status] ?? TRACKING_STATUS_META.DRAFT
    : mediaMode
      ? MEDIA_STATUS_META[status] ?? MEDIA_STATUS_META.DRAFT
      : TASK_STATUS_META[status] ?? TASK_STATUS_META.DRAFT;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.colorClass}`}
    >
      {meta.label}
    </span>
  );
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  const meta = PRIORITY_META[priority] ?? PRIORITY_META.NORMAL;
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
    >
      {meta.label}
    </span>
  );
}

export function TaskTypeBadge({ taskType }: { taskType: TaskType }) {
  const meta = TASK_TYPE_META[taskType] ?? TASK_TYPE_META.OTHER;
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
      {meta.label}
    </span>
  );
}
