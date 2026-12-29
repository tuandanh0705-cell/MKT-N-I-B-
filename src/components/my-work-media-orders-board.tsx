"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Circle,
  Clapperboard,
  Clock,
  ExternalLink,
  FileText,
  Film,
  Hourglass,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  MessageSquare,
  Palette,
  Play,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { PirateAvatar } from "@/components/pirate-art";
import { TaskStatusBadge } from "@/components/status-badge";
import type { DrawerTab } from "@/components/task-drawer";
import { isCompletedTaskStatus } from "@/components/my-work-task-row";
import {
  TASK_TYPE_META,
  isTaskOverdue,
  taskRequiresLeaderApproval,
} from "@/lib/constants";
import { formatVnDate, formatVnDateTime, getVnDateString } from "@/lib/dates";
import {
  VIDEO_ORDER_KIND_META,
  countFilledScriptRows,
  getTaskPrimaryVideoKind,
  normalizeMediaBriefItems,
  type VideoOrderKind,
} from "@/lib/media-brief";
import {
  extractAssetPreviewImageUrl,
  splitMediaOrderAssets,
} from "@/lib/output-helpers";
import { getSubmitReviewButtonLabel } from "@/lib/workflow";
import type { TaskItem } from "@/types/crm";

export type MediaBoardTab =
  | "ALL"
  | "TODO"
  | "IN_PROGRESS"
  | "WAITING"
  | "DONE";

type OrderViewMode = "CARDS" | "TABLE";

interface MyWorkMediaOrdersBoardProps {
  tasks: TaskItem[];
  currentUserScope: string;
  todayDate: string;
  togglingTaskId: string | null;
  onOpenTask: (
    taskId: string,
    openChat?: boolean,
    tabOverride?: DrawerTab
  ) => void;
  onChangeStatus: (task: TaskItem, nextStatus: "DRAFT" | "IN_PROGRESS") => void;
  onSubmitForReview: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
}

export function getMediaTaskBucket(
  status: string
): Exclude<MediaBoardTab, "ALL"> {
  switch (status) {
    case "DRAFT":
    case "BRIEF_REVIEW":
      return "TODO";
    case "IN_PROGRESS":
    case "REVISION_NEEDED":
      return "IN_PROGRESS";
    case "REQUESTER_REVIEW":
    case "WAITING_APPROVAL":
      return "WAITING";
    case "APPROVED_FINAL":
    case "PUBLISHED":
    case "DONE":
      return "DONE";
    default:
      return "TODO";
  }
}

function compareByDeadlineAsc(a: TaskItem, b: TaskItem): number {
  const aDue = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
  const bDue = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
  if (aDue !== bDue) return aDue - bDue;

  const aRush = a.isRushOrder ? 0 : 1;
  const bRush = b.isRushOrder ? 0 : 1;
  if (aRush !== bRush) return aRush - bRush;

  return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
}

function compareCompletedDesc(a: TaskItem, b: TaskItem): number {
  // Ưu tiên đơn Đã duyệt Final chờ chốt xong lên đầu, sau đó xếp mới hoàn thành nhất
  const aPendingClose = a.status === "APPROVED_FINAL" ? 0 : 1;
  const bPendingClose = b.status === "APPROVED_FINAL" ? 0 : 1;
  if (aPendingClose !== bPendingClose) return aPendingClose - bPendingClose;

  const aTime = a.completedAt
    ? new Date(a.completedAt).getTime()
    : a.dueAt
      ? new Date(a.dueAt).getTime()
      : new Date(a.createdAt).getTime();
  const bTime = b.completedAt
    ? new Date(b.completedAt).getTime()
    : b.dueAt
      ? new Date(b.dueAt).getTime()
      : new Date(b.createdAt).getTime();
  return bTime - aTime;
}

function getOrderUnitLabel(task: TaskItem): string {
  const qty = Math.max(1, task.quantity || 1);
  if (task.taskType === "MEDIA_IMAGE") return `${qty} ảnh`;
  if (task.taskType === "MEDIA_VIDEO") return `${qty} video`;
  return `${qty} ${TASK_TYPE_META[task.taskType]?.label || "việc"}`;
}

function getShortRatioBadge(ratio: string): string {
  const clean = ratio.trim();
  const parenIdx = clean.indexOf("(");
  if (parenIdx > 0) {
    return clean.slice(0, parenIdx).trim();
  }
  return clean.length > 22 ? `${clean.slice(0, 20)}…` : clean;
}

function getDeliverableAssets(task: TaskItem) {
  return splitMediaOrderAssets(task).mediaDeliverableAssets;
}

function getOrderReferenceAssets(task: TaskItem) {
  return splitMediaOrderAssets(task).orderReferenceAssets;
}

function getLatestMediaFeedback(task: TaskItem): {
  id: string;
  content: string;
  authorName: string;
  authorRole?: string;
  createdAt: string | Date;
  fromParentCode?: string;
  totalCount: number;
} | null {
  const ownComments = task.comments ?? [];
  const parentComments = task.parentTask?.comments ?? [];
  const combined = [
    ...ownComments.map((c) => ({ ...c, fromParentCode: undefined as string | undefined })),
    ...parentComments.map((c) => ({
      ...c,
      fromParentCode: task.parentTask?.code,
    })),
  ].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const ownCount = Math.max(task._count?.comments ?? 0, ownComments.length);
  const totalCount = ownCount + parentComments.length;
  if (combined.length === 0) return null;

  // Khi đơn đang Cần sửa, ưu tiên hiển thị feedback mới nhất từ Leader / Người Order (hoặc comment mới nhất)
  const preferred =
    task.status === "REVISION_NEEDED"
      ? combined.find((c) => c.author?.role === "LEADER") ?? combined[0]
      : combined[0];

  return {
    id: preferred.id,
    content: preferred.content,
    authorName: preferred.author?.name || "Nhân sự",
    authorRole: preferred.author?.role,
    createdAt: preferred.createdAt,
    fromParentCode: preferred.fromParentCode,
    totalCount,
  };
}

const TAB_LABEL_MAP: Record<MediaBoardTab, string> = {
  ALL: "Tất cả",
  TODO: "Chưa làm",
  IN_PROGRESS: "Đang làm",
  WAITING: "Chờ duyệt",
  DONE: "Đã xong",
};

export function MyWorkMediaOrdersBoard({
  tasks,
  currentUserScope,
  todayDate,
  togglingTaskId,
  onOpenTask,
  onChangeStatus,
  onSubmitForReview,
  onToggleDone,
}: MyWorkMediaOrdersBoardProps) {
  const isVideoSpecialist = currentUserScope === "MEDIA_VIDEO";

  const [activeTab, setActiveTab] = useState<MediaBoardTab>("IN_PROGRESS");
  const [onlyRevisionInProgress, setOnlyRevisionInProgress] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [requesterFilter, setRequesterFilter] = useState("ALL");
  const [projectFilter, setProjectFilter] = useState("ALL");
  const [videoKindFilter, setVideoKindFilter] = useState<
    "ALL" | VideoOrderKind
  >("ALL");
  const [viewMode, setViewMode] = useState<OrderViewMode>("CARDS");

  // Danh sách người order & dự án thực tế xuất hiện trong các task giao cho Media
  const requesterOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; count: number; openCount: number }
    >();
    for (const t of tasks) {
      const existing = map.get(t.requester.id);
      const isOpen =
        !isCompletedTaskStatus(t.status) && t.status !== "APPROVED_FINAL";
      if (existing) {
        existing.count += 1;
        if (isOpen) existing.openCount += 1;
      } else {
        map.set(t.requester.id, {
          id: t.requester.id,
          name: t.requester.name,
          count: 1,
          openCount: isOpen ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      b.openCount !== a.openCount
        ? b.openCount - a.openCount
        : a.name.localeCompare(b.name, "vi")
    );
  }, [tasks]);

  const projectOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const t of tasks) {
      const existing = map.get(t.project.id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(t.project.id, {
          id: t.project.id,
          name: t.project.name,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "vi")
    );
  }, [tasks]);

  const hasAnyVideoTask = useMemo(
    () => isVideoSpecialist || tasks.some((t) => t.taskType === "MEDIA_VIDEO"),
    [isVideoSpecialist, tasks]
  );

  // Thống kê rõ ràng theo đúng 5 nhóm: Tất cả / Chưa làm / Đang làm / Chờ duyệt / Đã xong
  const summary = useMemo(() => {
    let totalUnits = 0;
    let totalOverdue = 0;

    let todoCount = 0;
    let todoUnits = 0;
    let todoOverdue = 0;

    let inProgressCount = 0;
    let inProgressUnits = 0;
    let inProgressOverdue = 0;
    let revisionCount = 0;

    let waitingCount = 0;
    let waitingUnits = 0;

    let doneCount = 0;
    let doneUnits = 0;
    let approvedAwaitingDoneCount = 0;

    for (const t of tasks) {
      const qty = Math.max(1, t.quantity || 1);
      const bucket = getMediaTaskBucket(t.status);
      const overdue = isTaskOverdue(t);

      totalUnits += qty;
      if (overdue) totalOverdue += 1;

      if (bucket === "TODO") {
        todoCount += 1;
        todoUnits += qty;
        if (overdue) todoOverdue += 1;
      } else if (bucket === "IN_PROGRESS") {
        inProgressCount += 1;
        inProgressUnits += qty;
        if (overdue) inProgressOverdue += 1;
        if (t.status === "REVISION_NEEDED") revisionCount += 1;
      } else if (bucket === "WAITING") {
        waitingCount += 1;
        waitingUnits += qty;
      } else {
        doneCount += 1;
        doneUnits += qty;
        if (t.status === "APPROVED_FINAL") approvedAwaitingDoneCount += 1;
      }
    }

    return {
      total: tasks.length,
      totalUnits,
      totalOverdue,
      todoCount,
      todoUnits,
      todoOverdue,
      inProgressCount,
      inProgressUnits,
      inProgressOverdue,
      revisionCount,
      waitingCount,
      waitingUnits,
      doneCount,
      doneUnits,
      approvedAwaitingDoneCount,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = tasks.filter((t) => {
      // 1. Lọc theo 5 tab trạng thái
      if (activeTab !== "ALL") {
        const bucket = getMediaTaskBucket(t.status);
        if (bucket !== activeTab) return false;
        if (
          activeTab === "IN_PROGRESS" &&
          onlyRevisionInProgress &&
          t.status !== "REVISION_NEEDED"
        ) {
          return false;
        }
      }

      // 2. Lọc theo người order
      if (requesterFilter !== "ALL" && t.requester.id !== requesterFilter) {
        return false;
      }

      // 3. Lọc theo dự án
      if (projectFilter !== "ALL" && t.project.id !== projectFilter) {
        return false;
      }

      // 4. Lọc theo loại video (Quay & Dựng / Dựng Video)
      if (videoKindFilter !== "ALL") {
        const primaryKind = getTaskPrimaryVideoKind(t.mediaBriefItemsJson);
        if (primaryKind !== videoKindFilter) return false;
      }

      // 5. Tìm kiếm nhanh
      if (!q) return true;
      const briefItems = normalizeMediaBriefItems(t.mediaBriefItemsJson);
      const briefText = briefItems
        .map((it) =>
          [
            it.ratio,
            it.content,
            it.note,
            it.shootScript?.scriptTitle,
            it.editScript?.thumbnailTitle,
          ]
            .filter(Boolean)
            .join(" ")
        )
        .join(" ")
        .toLowerCase();

      return (
        t.title.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.requester.name.toLowerCase().includes(q) ||
        t.project.name.toLowerCase().includes(q) ||
        (t.externalSenderName || "").toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        briefText.includes(q)
      );
    });

    // Sắp xếp:
    // - Tất cả / Chưa làm / Đang làm / Chờ duyệt: xếp STRICT theo hạn deadline tăng dần (gần nhất / quá hạn lên đầu)
    // - Đã xong: xếp các đơn mới xong / chờ chốt xong lên đầu
    if (activeTab === "DONE") {
      return [...matched].sort(compareCompletedDesc);
    }
    return [...matched].sort(compareByDeadlineAsc);
  }, [
    tasks,
    activeTab,
    onlyRevisionInProgress,
    requesterFilter,
    projectFilter,
    videoKindFilter,
    searchQuery,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    requesterFilter !== "ALL" ||
    projectFilter !== "ALL" ||
    videoKindFilter !== "ALL" ||
    (activeTab === "IN_PROGRESS" && onlyRevisionInProgress);

  const unitWord = isVideoSpecialist ? "video" : "ảnh";

  function selectTab(nextTab: MediaBoardTab) {
    setActiveTab(nextTab);
    if (nextTab !== "IN_PROGRESS") {
      setOnlyRevisionInProgress(false);
    }
  }

  function renderOrderActionButtons(t: TaskItem, compact = false) {
    const busy = togglingTaskId === t.id;
    const isCompleted = isCompletedTaskStatus(t.status);
    const requiresApproval = taskRequiresLeaderApproval(t);

    if (isCompleted) {
      return (
        <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Đã xong
        </span>
      );
    }

    if (t.status === "APPROVED_FINAL") {
      return (
        <button
          type="button"
          data-testid={`media-done-btn-${t.code}`}
          disabled={busy}
          onClick={() => onToggleDone(t)}
          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {compact ? "Xong" : "Hoàn tất đơn"}
        </button>
      );
    }

    if (t.status === "BRIEF_REVIEW") {
      return (
        <span className="inline-flex items-center gap-1 rounded-xl bg-orange-50 border border-orange-200 px-2.5 py-1.5 text-[11px] font-bold text-orange-800">
          <Hourglass className="w-3.5 h-3.5" />
          {compact ? "Chờ Brief" : "Chờ Leader duyệt Brief"}
        </span>
      );
    }

    if (t.status === "REQUESTER_REVIEW") {
      return (
        <button
          type="button"
          onClick={() => onOpenTask(t.id, false, "OUTPUT_QC")}
          className="rounded-xl border border-cyan-200 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {compact
            ? "Sửa file"
            : `Chờ ${t.requester?.name || "Order"} check • Sửa file`}
        </button>
      );
    }

    if (t.status === "WAITING_APPROVAL") {
      return (
        <button
          type="button"
          onClick={() => onOpenTask(t.id, false, "OUTPUT_QC")}
          className="rounded-xl border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-800 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {compact ? "Sửa file" : "Chờ Leader duyệt • Sửa file"}
        </button>
      );
    }

    // Chưa làm (DRAFT) -> Nút chính 1 chạm "Bắt đầu làm" (DRAFT -> IN_PROGRESS)
    if (t.status === "DRAFT") {
      return (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            data-testid={`media-start-btn-${t.code}`}
            disabled={busy}
            onClick={() => onChangeStatus(t, "IN_PROGRESS")}
            className="rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            title="Chuyển trạng thái sang Đang làm"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {compact ? "Bắt đầu" : "Bắt đầu làm"}
          </button>
          {!compact && requiresApproval && (
            <button
              type="button"
              data-testid={`media-board-submit-btn-${t.code}`}
              disabled={busy}
              onClick={() => onSubmitForReview(t)}
              className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-800 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
              title="Nộp thành phẩm ngay để gửi duyệt"
            >
              <Upload className="w-3.5 h-3.5" />
              Nộp bài
            </button>
          )}
        </div>
      );
    }

    // Đang làm (IN_PROGRESS) hoặc Cần sửa (REVISION_NEEDED)
    const revertTodoButton =
      t.status === "IN_PROGRESS" ? (
        <button
          type="button"
          data-testid={`media-revert-todo-btn-${t.code}`}
          disabled={busy}
          onClick={() => onChangeStatus(t, "DRAFT")}
          title="Chuyển lại về Chưa làm"
          className="rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-600 px-2 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          {!compact && <span>Chưa làm</span>}
        </button>
      ) : null;

    if (requiresApproval) {
      const deliverables = getDeliverableAssets(t);
      const hasDeliverable = deliverables.length > 0;
      const submitMeta = getSubmitReviewButtonLabel(t, undefined, "MEMBER");
      return (
        <div className="inline-flex items-center gap-1.5">
          {revertTodoButton}
          <button
            type="button"
            data-testid={`media-board-submit-btn-${t.code}`}
            disabled={busy}
            onClick={() => onSubmitForReview(t)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50 ${
              t.status === "REVISION_NEEDED"
                ? "bg-rose-600 hover:bg-rose-700"
                : submitMeta.routesToRequester
                  ? "bg-cyan-600 hover:bg-cyan-700"
                  : "bg-indigo-600 hover:bg-indigo-700"
            }`}
            title={
              hasDeliverable
                ? submitMeta.shortHint
                : submitMeta.routesToRequester
                  ? `Mở tab Output để dán link thành phẩm và gửi ${t.requester?.name || "người Order"} check`
                  : "Mở tab Output để dán link thành phẩm và gửi Leader duyệt"
            }
          >
            {hasDeliverable ? (
              <Send className="w-3.5 h-3.5" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {compact
              ? hasDeliverable
                ? submitMeta.routesToRequester
                  ? "Gửi check"
                  : "Gửi duyệt"
                : "Nộp bài"
              : t.status === "REVISION_NEEDED"
                ? submitMeta.revisionLabel
                : hasDeliverable
                  ? submitMeta.label
                  : submitMeta.routesToRequester
                    ? `Nộp & ${submitMeta.label}`
                    : "Nộp bài & Gửi duyệt"}
          </button>
        </div>
      );
    }

    return (
      <div className="inline-flex items-center gap-1.5">
        {revertTodoButton}
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleDone(t)}
          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Hoàn tất
        </button>
      </div>
    );
  }

  const tabs: Array<{
    id: MediaBoardTab;
    label: string;
    count: number;
    subtext: string;
    alertPill?: string;
    alertTone?: "rose" | "emerald";
    icon: typeof Layers;
    activeClass: string;
    idleClass: string;
    countClass: string;
    labelClass: string;
  }> = [
    {
      id: "ALL",
      label: "Tất cả",
      count: summary.total,
      subtext: "Xếp theo hạn deadline",
      alertPill:
        summary.totalOverdue > 0 ? `${summary.totalOverdue} quá hạn` : undefined,
      alertTone: "rose",
      icon: Layers,
      activeClass: "border-blue-600 bg-blue-50/90 shadow-sm ring-2 ring-blue-200/70",
      idleClass: "border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30",
      countClass: "text-blue-700",
      labelClass: "text-blue-900",
    },
    {
      id: "TODO",
      label: "Chưa làm",
      count: summary.todoCount,
      subtext:
        summary.todoUnits > 0
          ? `${summary.todoUnits} ${unitWord} mới nhận`
          : "Chờ bắt đầu",
      alertPill:
        summary.todoOverdue > 0 ? `${summary.todoOverdue} trễ` : undefined,
      alertTone: "rose",
      icon: Circle,
      activeClass: "border-amber-500 bg-amber-50/90 shadow-sm ring-2 ring-amber-200/70",
      idleClass: "border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/30",
      countClass: "text-amber-700",
      labelClass: "text-amber-900",
    },
    {
      id: "IN_PROGRESS",
      label: "Đang làm",
      count: summary.inProgressCount,
      subtext:
        summary.inProgressUnits > 0
          ? `${summary.inProgressUnits} ${unitWord} đang xử lý`
          : "Đang thực hiện",
      alertPill:
        summary.revisionCount > 0
          ? `${summary.revisionCount} cần sửa`
          : summary.inProgressOverdue > 0
            ? `${summary.inProgressOverdue} trễ`
            : undefined,
      alertTone: "rose",
      icon: Play,
      activeClass: "border-sky-600 bg-sky-50/90 shadow-sm ring-2 ring-sky-200/70",
      idleClass: "border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/30",
      countClass: "text-sky-700",
      labelClass: "text-sky-900",
    },
    {
      id: "WAITING",
      label: "Chờ duyệt",
      count: summary.waitingCount,
      subtext:
        summary.waitingUnits > 0
          ? `${summary.waitingUnits} ${unitWord} đã nộp`
          : "Đang chờ check / duyệt",
      icon: Hourglass,
      activeClass: "border-violet-600 bg-violet-50/90 shadow-sm ring-2 ring-violet-200/70",
      idleClass: "border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/30",
      countClass: "text-violet-700",
      labelClass: "text-violet-900",
    },
    {
      id: "DONE",
      label: "Đã xong",
      count: summary.doneCount,
      subtext:
        summary.doneUnits > 0
          ? `${summary.doneUnits} ${unitWord} hoàn tất`
          : "Đã duyệt & hoàn thành",
      alertPill:
        summary.approvedAwaitingDoneCount > 0
          ? `${summary.approvedAwaitingDoneCount} đã duyệt`
          : undefined,
      alertTone: "emerald",
      icon: CheckCircle2,
      activeClass: "border-emerald-600 bg-emerald-50/90 shadow-sm ring-2 ring-emerald-200/70",
      idleClass: "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/30",
      countClass: "text-emerald-700",
      labelClass: "text-emerald-900",
    },
  ];

  return (
    <div className="clay-card rounded-[24px] p-4 sm:p-5 space-y-4">
      {/* Header Nhật Ký Hải Trình chuyên biệt cho Design / Edit */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
              isVideoSpecialist
                ? "bg-violet-100 text-violet-700 border border-violet-200"
                : "bg-amber-100 text-amber-800 border border-amber-200"
            }`}
          >
            {isVideoSpecialist ? (
              <Clapperboard className="w-5 h-5" />
            ) : (
              <Palette className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
              {isVideoSpecialist
                ? "Nhật Ký Hải Trình — Order Video Từ Mọi Người"
                : "Nhật Ký Hải Trình — Order Thiết Kế Từ Mọi Người"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isVideoSpecialist
                ? "Phân nhóm rõ 5 trạng thái • Tab Tất cả tự động xếp ưu tiên theo hạn deadline gần nhất."
                : "Phân nhóm rõ 5 trạng thái • Tab Tất cả tự động xếp ưu tiên theo hạn deadline gần nhất."}
            </p>
          </div>
        </div>

        {/* Chuyển chế độ Thẻ / Bảng */}
        <div className="inline-flex rounded-xl bg-amber-50 p-0.5 border border-amber-200">
          <button
            type="button"
            data-testid="media-view-cards"
            onClick={() => setViewMode("CARDS")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              viewMode === "CARDS"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-700 hover:bg-amber-100"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Dạng thẻ
          </button>
          <button
            type="button"
            data-testid="media-view-table"
            onClick={() => setViewMode("TABLE")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              viewMode === "TABLE"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-700 hover:bg-amber-100"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Dạng bảng
          </button>
        </div>
      </div>

      {/* 5 Tab phân loại rõ ràng: Tất cả (xếp theo deadline) | Chưa làm | Đang làm | Chờ duyệt | Đã xong */}
      <div
        role="tablist"
        aria-label="Phân loại trạng thái công việc Media"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`media-tab-${item.id}`}
              onClick={() => selectTab(item.id)}
              className={`text-left rounded-2xl border-2 px-3.5 py-3 transition cursor-pointer ${
                isActive ? item.activeClass : item.idleClass
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${item.labelClass}`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.alertPill && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                      item.alertTone === "emerald"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {item.alertPill}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span
                  data-testid={`media-tab-count-${item.id}`}
                  className={`text-2xl font-black tabular-nums leading-none ${item.countClass}`}
                >
                  {item.count}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 truncate">
                  {item.subtext}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Thanh tìm kiếm + lọc phụ + chỉ báo thứ tự sắp xếp */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên task, mã đơn, người đặt, dự án hoặc nội dung brief..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none pl-9 pr-8 py-1.5 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                title="Xóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={requesterFilter}
            onChange={(e) => setRequesterFilter(e.target.value)}
            aria-label="Lọc theo người order"
            className="rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer"
          >
            <option value="ALL">
              Tất cả người order ({requesterOptions.length})
            </option>
            {requesterOptions.map((req) => (
              <option key={req.id} value={req.id}>
                {req.name} ({req.count})
              </option>
            ))}
          </select>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Lọc theo dự án"
            className="rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer"
          >
            <option value="ALL">Tất cả dự án ({projectOptions.length})</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.count})
              </option>
            ))}
          </select>

          {hasAnyVideoTask && (
            <div className="inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: "ALL", label: "Mọi video" },
                  { id: "SHOOT_AND_EDIT", label: "🎥 Quay & Dựng" },
                  { id: "EDIT_ONLY", label: "✂️ Dựng" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setVideoKindFilter(opt.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                    videoKindFilter === opt.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setRequesterFilter("ALL");
                setProjectFilter("ALL");
                setVideoKindFilter("ALL");
                setOnlyRevisionInProgress(false);
              }}
              className="rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Xóa lọc</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Thanh trạng thái đang xem + thứ tự sắp xếp rõ ràng */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-700">
              {TAB_LABEL_MAP[activeTab]} ({filteredTasks.length} task)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              <ArrowUpDown className="w-3 h-3 text-blue-600" />
              {activeTab === "DONE"
                ? "Mới hoàn thành gần nhất"
                : "Xếp theo hạn deadline gần nhất → xa nhất"}
            </span>
          </div>

          {activeTab === "IN_PROGRESS" && summary.revisionCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyRevisionInProgress((prev) => !prev)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                onlyRevisionInProgress
                  ? "bg-rose-600 border-rose-600 text-white"
                  : "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100"
              }`}
            >
              🔧 Chỉ xem Cần sửa ({summary.revisionCount})
            </button>
          )}
        </div>
      </div>

      {/* Danh sách Task */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="text-sm font-extrabold text-slate-800">
            {hasActiveFilters
              ? "Không tìm thấy task nào khớp bộ lọc hiện tại."
              : activeTab === "ALL"
                ? "Hiện chưa có task nào được giao cho bạn!"
                : `Hiện chưa có task nào ở mục "${TAB_LABEL_MAP[activeTab]}".`}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {activeTab === "TODO"
              ? "Các đơn Order Ảnh / Video mới gửi tới bạn sẽ nằm tại đây trước khi bạn bấm Bắt đầu làm."
              : activeTab === "IN_PROGRESS"
                ? "Bấm 'Bắt đầu làm' ở tab Chưa làm để đưa task vào danh sách Đang làm."
                : activeTab === "WAITING"
                  ? "Sau khi bạn nộp thành phẩm, đơn chờ Người Order check hoặc Leader duyệt sẽ hiển thị tại đây."
                  : activeTab === "DONE"
                    ? "Các đơn đã được Leader duyệt Final và hoàn tất sẽ lưu lại tại đây."
                    : "Khi team đặt Brief Ảnh hoặc Brief Video cho bạn, đơn hàng sẽ xuất hiện ngay tại đây xếp theo hạn deadline."}
          </p>
          {activeTab !== "ALL" && summary.total > 0 && (
            <button
              type="button"
              onClick={() => selectTab("ALL")}
              className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 hover:border-blue-300 px-3.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Xem tất cả ({summary.total}) task theo hạn deadline
            </button>
          )}
        </div>
      ) : viewMode === "CARDS" ? (
        <div className="space-y-3" data-testid="media-cards-list">
          {filteredTasks.map((t) => {
            const overdue = isTaskOverdue(t);
            const dueYmd = t.dueAt ? getVnDateString(new Date(t.dueAt)) : null;
            const isDueToday = dueYmd === todayDate;
            const briefItems = normalizeMediaBriefItems(t.mediaBriefItemsJson);
            const primaryVideoKind =
              t.taskType === "MEDIA_VIDEO"
                ? getTaskPrimaryVideoKind(t.mediaBriefItemsJson)
                : null;
            const totalScriptRows = briefItems.reduce(
              (acc, item) => acc + countFilledScriptRows(item),
              0
            );
            const firstBriefPreviewTitle =
              briefItems[0]?.shootScript?.scriptTitle ||
              briefItems[0]?.editScript?.thumbnailTitle ||
              "";
            const orderRefAssets = getOrderReferenceAssets(t);
            const orderRefImages = orderRefAssets.filter((a) =>
              Boolean(extractAssetPreviewImageUrl(a.url))
            );
            const briefLinkAsset =
              orderRefAssets.find((a) => !extractAssetPreviewImageUrl(a.url)) ??
              null;
            const deliverableAssets = getDeliverableAssets(t);
            const latestDeliverable =
              deliverableAssets[deliverableAssets.length - 1] ?? null;
            const latestFeedback = getLatestMediaFeedback(t);
            const commentCount =
              latestFeedback?.totalCount ??
              (t._count?.comments ?? t.comments?.length ?? 0);
            const isLeaderOrRevisionFeedback = Boolean(
              latestFeedback &&
                (t.status === "REVISION_NEEDED" ||
                  latestFeedback.authorRole === "LEADER")
            );

            const bucket = getMediaTaskBucket(t.status);
            const leftAccent =
              t.status === "REVISION_NEEDED" || overdue
                ? "border-l-rose-500"
                : bucket === "TODO"
                  ? "border-l-amber-400"
                  : t.status === "REQUESTER_REVIEW"
                    ? "border-l-cyan-500"
                    : t.status === "WAITING_APPROVAL"
                      ? "border-l-violet-500"
                      : bucket === "DONE"
                        ? "border-l-emerald-500"
                        : "border-l-sky-500";

            return (
              <div
                key={t.id}
                data-testid={`media-task-card-${t.code}`}
                data-task-code={t.code}
                data-task-status={t.status}
                className={`rounded-2xl border border-slate-200/90 border-l-4 ${leftAccent} bg-white hover:border-amber-300/90 hover:shadow-sm transition p-4 space-y-3`}
              >
                {/* Hàng trên: Người order + Dự án + Mã đơn + Trạng thái */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 border border-slate-200 pl-1 pr-2.5 py-0.5">
                      <PirateAvatar
                        name={t.requester.name}
                        color={t.requester.avatarColor}
                        pirateCharacter={t.requester.pirateCharacter}
                        size="sm"
                      />
                      <span className="text-[11px] text-slate-500 font-medium">
                        Order từ
                      </span>
                      <span className="text-xs font-extrabold text-slate-900">
                        {t.requester.name}
                      </span>
                    </div>

                    {t.isOutsideDepartment && (
                      <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[11px] font-bold text-orange-800">
                        📋 Ngoài team
                        {t.externalSenderName ? ` • ${t.externalSenderName}` : ""}
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: t.project.color }}
                      />
                      {t.project.name}
                    </span>

                    <span className="font-mono text-[11px] font-bold text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-1.5 py-0.5">
                      {t.code}
                    </span>

                    <span className="text-[11px] text-slate-400 font-medium">
                      Đặt {formatVnDate(t.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {t.isRushOrder && (
                      <span className="rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[11px] font-extrabold text-rose-700">
                        ⚡ Gấp
                      </span>
                    )}
                    <TaskStatusBadge
                      status={t.status}
                      isTrackingOnly={Boolean(t.isTrackingOnly)}
                      mediaMode
                    />
                  </div>
                </div>

                {/* Hàng giữa: Tiêu đề + Thông số số lượng / Loại video / Kích thước ảnh */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onOpenTask(t.id, false, "OVERVIEW")}
                    className="text-left text-base font-extrabold text-slate-900 hover:text-amber-700 transition cursor-pointer leading-snug"
                  >
                    {t.title}
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-extrabold ${
                        t.taskType === "MEDIA_VIDEO"
                          ? "bg-violet-50 border-violet-200 text-violet-800"
                          : "bg-amber-50 border-amber-200 text-amber-900"
                      }`}
                    >
                      {t.taskType === "MEDIA_VIDEO" ? (
                        <Film className="w-3.5 h-3.5" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5" />
                      )}
                      {getOrderUnitLabel(t)}
                    </span>

                    {primaryVideoKind && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold ${VIDEO_ORDER_KIND_META[primaryVideoKind].badgeClass}`}
                      >
                        <span>
                          {VIDEO_ORDER_KIND_META[primaryVideoKind].badgeEmoji}
                        </span>
                        <span>
                          {VIDEO_ORDER_KIND_META[primaryVideoKind].label}
                        </span>
                        {totalScriptRows > 0 && (
                          <span className="opacity-80">
                            • {totalScriptRows}{" "}
                            {primaryVideoKind === "SHOOT_AND_EDIT"
                              ? "cảnh"
                              : "scene"}
                          </span>
                        )}
                      </span>
                    )}

                    {t.taskType === "MEDIA_IMAGE" &&
                      briefItems.slice(0, 4).map((item, idx) => (
                        <span
                          key={item.id || idx}
                          className="rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                        >
                          Ảnh {idx + 1}: {getShortRatioBadge(item.ratio)}
                        </span>
                      ))}
                    {t.taskType === "MEDIA_IMAGE" && briefItems.length > 4 && (
                      <span className="rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                        +{briefItems.length - 4} ảnh khác
                      </span>
                    )}

                    {t.taskType === "MEDIA_VIDEO" && briefItems[0]?.ratio && (
                      <span className="rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {getShortRatioBadge(briefItems[0].ratio)}
                      </span>
                    )}

                    {orderRefImages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenTask(t.id, false, "OVERVIEW")}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-extrabold text-amber-900 transition cursor-pointer"
                        title="Xem ảnh demo / mẫu tham khảo người order đã gửi"
                      >
                        <ImageIcon className="w-3 h-3 text-amber-700" />
                        {orderRefImages.length} ảnh Demo / Mẫu
                      </button>
                    )}

                    {briefLinkAsset && (
                      <a
                        href={briefLinkAsset.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2 py-0.5 text-[11px] font-bold text-sky-800 transition"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Link Brief / Tư liệu
                      </a>
                    )}

                    {latestDeliverable &&
                      (extractAssetPreviewImageUrl(latestDeliverable.url) ? (
                        <button
                          type="button"
                          onClick={() => onOpenTask(t.id, false, "OUTPUT_QC")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800 transition cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Đã nộp {deliverableAssets.length} file
                        </button>
                      ) : (
                        <a
                          href={latestDeliverable.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800 transition"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Đã nộp {deliverableAssets.length} file
                        </a>
                      ))}
                  </div>

                  {firstBriefPreviewTitle &&
                  firstBriefPreviewTitle.toLowerCase() !==
                    t.title.toLowerCase() ? (
                    <p className="text-xs text-slate-600 line-clamp-1">
                      <span className="font-bold text-slate-700">
                        {primaryVideoKind === "EDIT_ONLY"
                          ? "Thumbnail: "
                          : "Kịch bản: "}
                      </span>
                      {firstBriefPreviewTitle}
                    </p>
                  ) : t.description ? (
                    <p className="text-xs text-slate-600 line-clamp-2 whitespace-pre-line">
                      {t.description}
                    </p>
                  ) : null}

                  {/* Hiển thị trực diện Feedback mới nhất từ Leader / Người Order (kể cả từ bài gốc) */}
                  {latestFeedback && (
                    <div
                      data-testid={`media-card-feedback-banner-${t.code}`}
                      className={`rounded-xl border px-3 py-2 text-xs space-y-1 ${
                        isLeaderOrRevisionFeedback
                          ? "bg-rose-50/90 border-rose-200 text-rose-950"
                          : "bg-sky-50/75 border-sky-200 text-sky-950"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-extrabold">
                          <MessageSquare
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isLeaderOrRevisionFeedback
                                ? "text-rose-600"
                                : "text-sky-600"
                            }`}
                          />
                          <span>
                            {latestFeedback.authorRole === "LEADER"
                              ? `Feedback từ Leader (${latestFeedback.authorName})`
                              : `Feedback từ ${latestFeedback.authorName}`}
                          </span>
                          {latestFeedback.fromParentCode && (
                            <span className="rounded-md bg-white/90 border border-current/20 px-1.5 py-0.5 text-[10px] font-bold">
                              Bài gốc {latestFeedback.fromParentCode}
                            </span>
                          )}
                          <span className="text-[10.5px] font-semibold opacity-70">
                            • {formatVnDateTime(latestFeedback.createdAt)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenTask(t.id, true, "CHAT")}
                          className={`text-[11px] font-extrabold underline cursor-pointer ${
                            isLeaderOrRevisionFeedback
                              ? "text-rose-700 hover:text-rose-900"
                              : "text-sky-700 hover:text-sky-900"
                          }`}
                        >
                          Xem &amp; phản hồi →
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed line-clamp-2 whitespace-pre-line opacity-95">
                        {latestFeedback.content}
                      </p>
                    </div>
                  )}
                </div>

                {/* Hàng đáy: Deadline + Nút thao tác nhanh */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold ${
                        overdue
                          ? "bg-rose-50 border-rose-200 text-rose-700"
                          : isDueToday
                            ? "bg-amber-50 border-amber-300 text-amber-900"
                            : t.dueAt
                              ? "bg-slate-50 border-slate-200 text-slate-700"
                              : "bg-slate-50/70 border-slate-200/70 text-slate-400"
                      }`}
                    >
                      {overdue ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span>
                        {t.dueAt
                          ? `Deadline: ${formatVnDateTime(t.dueAt)}${
                              overdue
                                ? " • Quá hạn"
                                : isDueToday
                                  ? " • Hôm nay"
                                  : ""
                            }`
                          : "Deadline: Chưa đặt hạn"}
                      </span>
                    </span>

                    {t.revisionCount > 0 && (
                      <span className="rounded-xl bg-rose-50 border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-700">
                        Sửa lần {t.revisionCount}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTask(t.id, false, "OVERVIEW")}
                      className="rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-slate-800 px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-700" />
                      Xem Brief
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenTask(t.id, true, "CHAT")}
                      className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                        isLeaderOrRevisionFeedback
                          ? "border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800"
                          : commentCount > 0
                            ? "border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Feedback</span>
                      {commentCount > 0 && (
                        <span
                          className={`rounded-full text-white px-1.5 py-0.2 text-[10px] font-extrabold ${
                            isLeaderOrRevisionFeedback
                              ? "bg-rose-600"
                              : "bg-sky-600"
                          }`}
                        >
                          {commentCount}
                        </span>
                      )}
                    </button>

                    {renderOrderActionButtons(t)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Chế độ Dạng bảng gọn gàng */
        <div
          className="overflow-x-auto rounded-2xl border border-slate-200"
          data-testid="media-table-view"
        >
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">Deadline</th>
                <th className="py-2.5 px-3">Đơn hàng &amp; Dự án</th>
                <th className="py-2.5 px-3">Người order</th>
                <th className="py-2.5 px-3 text-center">Số lượng</th>
                <th className="py-2.5 px-3">Trạng thái</th>
                <th className="py-2.5 px-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredTasks.map((t, idx) => {
                const overdue = isTaskOverdue(t);
                const dueYmd = t.dueAt
                  ? getVnDateString(new Date(t.dueAt))
                  : null;
                const isDueToday = dueYmd === todayDate;
                const primaryVideoKind =
                  t.taskType === "MEDIA_VIDEO"
                    ? getTaskPrimaryVideoKind(t.mediaBriefItemsJson)
                    : null;
                const latestFeedback = getLatestMediaFeedback(t);
                const commentCount =
                  latestFeedback?.totalCount ??
                  (t._count?.comments ?? t.comments?.length ?? 0);

                return (
                  <tr
                    key={t.id}
                    data-testid={`media-task-row-${t.code}`}
                    data-task-code={t.code}
                    data-task-status={t.status}
                    className="hover:bg-amber-50/40 transition align-middle"
                  >
                    <td className="py-3 px-3 text-center font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div
                        className={`font-bold ${
                          overdue
                            ? "text-rose-700"
                            : isDueToday
                              ? "text-amber-800"
                              : t.dueAt
                                ? "text-slate-800"
                                : "text-slate-400"
                        }`}
                      >
                        {t.dueAt ? formatVnDateTime(t.dueAt) : "Chưa đặt hạn"}
                      </div>
                      {overdue && (
                        <div className="text-[10px] font-extrabold text-rose-600">
                          Quá hạn
                        </div>
                      )}
                      {!overdue && isDueToday && (
                        <div className="text-[10px] font-bold text-amber-700">
                          Hôm nay
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[300px]">
                      <button
                        type="button"
                        onClick={() => onOpenTask(t.id, false, "OVERVIEW")}
                        className="text-left font-extrabold text-slate-900 hover:text-amber-700 line-clamp-1 cursor-pointer"
                      >
                        {t.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          {t.code}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: t.project.color }}
                          />
                          {t.project.name}
                        </span>
                        {primaryVideoKind && (
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${VIDEO_ORDER_KIND_META[primaryVideoKind].badgeClass}`}
                          >
                            {VIDEO_ORDER_KIND_META[primaryVideoKind].badgeEmoji}{" "}
                            {VIDEO_ORDER_KIND_META[primaryVideoKind].shortLabel}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <PirateAvatar
                          name={t.requester.name}
                          color={t.requester.avatarColor}
                          pirateCharacter={t.requester.pirateCharacter}
                          size="sm"
                        />
                        <div>
                          <div className="font-extrabold text-slate-900">
                            {t.requester.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatVnDate(t.createdAt)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 font-extrabold text-amber-900">
                        {getOrderUnitLabel(t)}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <TaskStatusBadge
                        status={t.status}
                        isTrackingOnly={Boolean(t.isTrackingOnly)}
                        mediaMode
                      />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenTask(t.id, false, "OVERVIEW")}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-amber-50 px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          Brief
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenTask(t.id, true, "CHAT")}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-sky-50 px-2 py-1 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                          title="Feedback"
                        >
                          <MessageSquare className="w-3 h-3" />
                          {commentCount > 0 ? commentCount : ""}
                        </button>
                        {renderOrderActionButtons(t, true)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
