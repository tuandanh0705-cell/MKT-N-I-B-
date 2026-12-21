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

export function TaskStatusBadge({
  status,
  isTrackingOnly = false,
}: {
  status: TaskStatus;
  isTrackingOnly?: boolean;
}) {
  const meta = isTrackingOnly
    ? TRACKING_STATUS_META[status] ?? TRACKING_STATUS_META.DRAFT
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
