"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Building2,
  Check,
  ClipboardCheck,
  ExternalLink,
  GraduationCap,
  LayoutGrid,
  List,
  Plus,
  Search,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { parseSavedAiQcResult } from "@/lib/gemini-shared";
import {
  isInlineUploadedMedia,
  isUploadedVideoAssetPath,
} from "@/lib/inline-media";
import type { LeaderLearningOverview } from "@/lib/knowledge-data";
import { TaskCard } from "@/components/task-card";
import { TaskStatusBadge } from "@/components/status-badge";
import { CreateTaskModal } from "@/components/create-task-modal";
import { LeaderOrderCheckModal } from "@/components/leader-order-check-modal";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { TaskDrawer } from "@/components/task-drawer";
import {
  getTaskAssigneeIds,
  getTaskAssignees,
  isUserAssignedToTask,
} from "@/lib/task-assignees";
import { DenDenMushiIcon, LogPose3DIcon } from "@/components/pirate-art";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import type {
  Pirate3DCardItem,
  Pirate3DCrewMemberInput,
} from "@/components/pirate-3d-stage";
import { MotivationalQuoteWidget } from "@/components/motivational-quote-widget";

const Pirate3DCrewCardGrid = dynamic(
  () =>
    import("@/components/pirate-3d-stage").then((m) => m.Pirate3DCrewCardGrid),
  { ssr: false }
);
const Pirate3DCrewStage = dynamic(
  () =>
    import("@/components/pirate-3d-stage").then((m) => m.Pirate3DCrewStage),
  { ssr: false }
);
import { BirthdayCelebrationBanner } from "@/components/birthday-banner";
import {
  NO_PROJECT_LABEL,
  TASK_TYPE_META,
  isNoProjectSlug,
  isTaskOverdue,
} from "@/lib/constants";
import { getPlatformChannelMeta } from "@/lib/platform-meta";
import { PlatformLogo } from "@/components/platform-logo";
import { getToneCopy } from "@/lib/tone";
import { formatVnDateTime } from "@/lib/dates";
import type {
  BirthdayMemberInfo,
  CapacityItem,
  CheckinItem,
  SimpleProject,
  SimpleUser,
  TaskItem,
} from "@/types/crm";

interface LeaderDashboardProps {
  initialTasks: TaskItem[];
  projects: SimpleProject[];
  users: SimpleUser[];
  capacity: CapacityItem[];
  todayCheckins: CheckinItem[];
  todayLeaves?: { userId: string; userName: string; leaveType: string }[];
  todayBirthdays?: BirthdayMemberInfo[];
  learningOverview?: LeaderLearningOverview;
  currentUserId?: string;
  todayDate: string;
  leaderTone?: string;
  leaderIcon?: string | null;
}

type QuickFilterMode = "OPEN" | "WAITING" | "OVERDUE" | "OUTSIDE" | "DONE" | "ALL";

export function LeaderDashboard({
  initialTasks,
  projects,
  users,
  capacity,
  todayCheckins,
  todayLeaves = [],
  todayBirthdays = [],
  learningOverview,
  currentUserId,
  todayDate,
  leaderTone = "PIRATE",
  leaderIcon,
}: LeaderDashboardProps) {
  const { showToast } = useToast();
  const tone = getToneCopy(leaderTone);
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks);
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }
  const [selectedProjectId, setSelectedProjectId] = useState<string>("ALL");
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>("ALL");
  const [quickMode, setQuickMode] = useState<QuickFilterMode>("OPEN");
  const [viewMode, setViewMode] = useState<"TABLE" | "GRID">("TABLE");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState<number>(25);
  const [quickApprovingId, setQuickApprovingId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [checkingOrderId, setCheckingOrderId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrderMode, setCreateOrderMode] = useState<"TASK" | "ADHOC">("TASK");
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [showCrewPanel, setShowCrewPanel] = useState(false);
  const [showShipDeck, setShowShipDeck] = useState(false);
  const [showAllPendingOrders, setShowAllPendingOrders] = useState(false);
  const listSectionRef = useRef<HTMLDivElement>(null);

  const {
    openCount,
    waitingReviewCount,
    overdueTasks,
    outsideDeptCount,
    doneCount,
    pendingExternalOrders,
  } = useMemo(() => {
    let open = 0;
    let waitingReview = 0;
    let outsideDept = 0;
    let done = 0;
    const overdue: TaskItem[] = [];
    const pendingExternal: TaskItem[] = [];

    for (const t of tasks) {
      if (t.status !== "DONE" && t.status !== "PUBLISHED") {
        open += 1;
      }
      if (t.status === "WAITING_APPROVAL" || t.status === "BRIEF_REVIEW") {
        waitingReview += 1;
      }
      if (isTaskOverdue(t)) {
        overdue.push(t);
      }
      if (t.isOutsideDepartment) {
        outsideDept += 1;
        if (
          t.status !== "DONE" &&
          t.status !== "PUBLISHED" &&
          (t.status === "BRIEF_REVIEW" || getTaskAssignees(t).length === 0)
        ) {
          pendingExternal.push(t);
        }
      }
      if (
        t.status === "APPROVED_FINAL" ||
        t.status === "PUBLISHED" ||
        t.status === "DONE"
      ) {
        done += 1;
      }
    }

    pendingExternal.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return {
      openCount: open,
      waitingReviewCount: waitingReview,
      overdueTasks: overdue,
      outsideDeptCount: outsideDept,
      doneCount: done,
      pendingExternalOrders: pendingExternal,
    };
  }, [tasks]);

  const checkingOrder = useMemo(
    () =>
      checkingOrderId
        ? tasks.find((t) => t.id === checkingOrderId) || null
        : null,
    [checkingOrderId, tasks]
  );
  const atRiskCheckins = useMemo(
    () => todayCheckins.filter((c) => c.status === "AT_RISK"),
    [todayCheckins]
  );

  const selectedAssigneeName =
    users.find((u) => u.id === selectedAssigneeId)?.name || null;

  const crew3DMembers: Pirate3DCrewMemberInput[] = useMemo(() => {
    const list: Pirate3DCrewMemberInput[] = [];
    const leader = users.find((u) => u.role === "LEADER");
    if (leader) {
      const leaderCheckin = todayCheckins.find((ch) => ch.user.id === leader.id);
      list.push({
        userId: leader.id,
        name: leader.name,
        departmentScope: "LEADER",
        pirateCharacter: leader.pirateCharacter,
        subtitle: "Chỉ huy toàn băng",
        checkinStatus: leaderCheckin?.status ?? "ON_TRACK",
      });
    }
    for (const c of capacity) {
      const checkedIn = todayCheckins.find((ch) => ch.user.id === c.userId);
      list.push({
        userId: c.userId,
        name: c.name,
        departmentScope: c.departmentScope,
        pirateCharacter: c.pirateCharacter,
        subtitle: c.limit
          ? `${c.used}/${c.limit} ${c.unit}`
          : `${c.activeTasksCount} việc`,
        checkinStatus: checkedIn?.status ?? "NONE",
      });
    }
    return list;
  }, [users, capacity, todayCheckins]);

  const crewCards: Pirate3DCardItem[] = useMemo(() => {
    return capacity.map((c) => {
      const checkedIn = todayCheckins.find((ch) => ch.user.id === c.userId);
      return {
        userId: c.userId,
        name: c.name,
        title: c.title,
        departmentScope: c.departmentScope,
        avatarColor: c.avatarColor,
        pirateCharacter: c.pirateCharacter,
        checkinStatus: checkedIn?.status ?? "NONE",
        checkinNote: checkedIn?.note ?? null,
        limit: c.limit,
        used: c.used,
        unit: c.unit,
        activeTasksCount: c.activeTasksCount,
        utilizationPercent: c.utilizationPercent,
        capacityStatus: c.status,
      };
    });
  }, [capacity, todayCheckins]);

  const hasNoProjectTasks = useMemo(
    () => tasks.some((t) => isNoProjectSlug(t.project.slug)),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedProjectId === "__NO_PROJECT__") {
        if (!isNoProjectSlug(t.project.slug)) return false;
      } else if (
        selectedProjectId !== "ALL" &&
        t.project.id !== selectedProjectId
      ) {
        return false;
      }
      if (
        selectedAssigneeId !== "ALL" &&
        !isUserAssignedToTask(t, selectedAssigneeId)
      ) {
        return false;
      }
      if (quickMode === "OPEN") {
        if (t.status === "DONE" || t.status === "PUBLISHED") return false;
      } else if (quickMode === "OVERDUE") {
        if (!isTaskOverdue(t)) return false;
      } else if (quickMode === "WAITING") {
        if (t.status !== "WAITING_APPROVAL" && t.status !== "BRIEF_REVIEW") {
          return false;
        }
      } else if (quickMode === "OUTSIDE") {
        if (!t.isOutsideDepartment) return false;
      } else if (quickMode === "DONE") {
        if (
          t.status !== "APPROVED_FINAL" &&
          t.status !== "PUBLISHED" &&
          t.status !== "DONE"
        ) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hit =
          t.title.toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q) ||
          t.project.name.toLowerCase().includes(q) ||
          getTaskAssignees(t).some((u) => u.name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [tasks, selectedProjectId, selectedAssigneeId, quickMode, searchQuery]);

  function handleTaskUpdated(updated: TaskItem) {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }

  function handleTaskDeleted(deletedId: string) {
    setTasks((prev) => prev.filter((t) => t.id !== deletedId));
  }

  function handleSelectAssignee(userId: string) {
    const next = selectedAssigneeId === userId ? "ALL" : userId;
    setSelectedAssigneeId(next);
    if (next !== "ALL") {
      listSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function handleAssignRowPic(target: TaskItem, nextIds: string[]) {
    setAssigningId(target.id);
    try {
      const res = await fetch(`/api/tasks/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assigneeIds: nextIds,
          assigneeId: nextIds[0] || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật được PIC.", "error");
        return;
      }
      if (data.task) handleTaskUpdated(data.task as TaskItem);
      window.dispatchEvent(new Event("reviews-count-updated"));
      const names = users
        .filter((u) => nextIds.includes(u.id))
        .map((u) => u.name)
        .join(", ");
      showToast(
        nextIds.length > 0
          ? `Đã giao PIC ${names} cho ${target.code}!`
          : `Đã bỏ phân công PIC của ${target.code}.`
      );
    } catch {
      showToast("Lỗi kết nối máy chủ.", "error");
    } finally {
      setAssigningId(null);
    }
  }

  async function handleQuickApproveRow(
    e: React.MouseEvent,
    target: TaskItem
  ) {
    e.stopPropagation();
    setQuickApprovingId(target.id);
    try {
      const action =
        target.status === "BRIEF_REVIEW" ? "APPROVE_BRIEF" : "APPROVE";
      const res = await fetch(`/api/tasks/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không duyệt được đầu việc.", "error");
        return;
      }
      if (data.task) handleTaskUpdated(data.task as TaskItem);
      window.dispatchEvent(new Event("reviews-count-updated"));
      showToast(
        action === "APPROVE_BRIEF"
          ? `Đã duyệt Brief ${target.code}!`
          : `Đã duyệt Final ${target.code}!`
      );
    } catch {
      showToast("Lỗi kết nối máy chủ.", "error");
    } finally {
      setQuickApprovingId(null);
    }
  }

  const displayedTasks = filteredTasks.slice(0, visibleLimit);

  return (
    <div className="space-y-3">
      {/* Thanh lệnh Boong Thuyền Trưởng gọn 1 hàng */}
      <div className="clay-hero rounded-[20px] px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h1 className="font-display text-sm sm:text-base font-black text-slate-900 leading-tight">
            {leaderIcon ? `${leaderIcon} ` : "🧭 "}
            {tone.leaderDeckTitle}
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 border border-white px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700 shadow-2xs">
            <span>☀️ {todayDate}</span>
            <span>•</span>
            <span>
              {todayCheckins.length}/
              {users.filter((u) => u.role === "MEMBER").length} check-in
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="leader-create-task-btn"
            onClick={() => {
              setCreateOrderMode("TASK");
              setCreateOpen(true);
            }}
            className="clay-btn-primary rounded-xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {tone.assignBtnLabel.replace(/^\+\s*/, "")}
          </button>
          <button
            type="button"
            data-testid="leader-create-adhoc-btn"
            onClick={() => {
              setCreateOrderMode("ADHOC");
              setCreateOpen(true);
            }}
            className="clay-kpi-sun rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-amber-950 hover:brightness-98 inline-flex items-center gap-1 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            Việc ngoài
          </button>
          <Link
            href="/outputs?readiness=NEEDS_REVIEW"
            className="clay-pill rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-blue-800 hover:bg-blue-50/70 inline-flex items-center gap-1 transition"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-blue-600" />
            Duyệt QC ({waitingReviewCount})
          </Link>
          <button
            type="button"
            onClick={() => setShowCrewPanel((v) => !v)}
            className={`rounded-xl px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer ${
              showCrewPanel
                ? "bg-blue-600 text-white shadow-sm"
                : "clay-pill text-slate-700 hover:bg-blue-50/70"
            }`}
          >
            <span>⚓ Biệt đội ({crewCards.length})</span>
          </button>
        </div>
      </div>

      <BirthdayCelebrationBanner
        todayBirthdays={todayBirthdays}
        currentUserId={currentUserId}
      />

      {todayLeaves.length > 0 && (
        <div className="clay-kpi-sun rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-2 text-xs text-amber-950">
          <span className="font-extrabold">🏖️ Lịch nghỉ hôm nay ({todayDate}):</span>
          {todayLeaves.map((l) => (
            <span
              key={l.userId}
              className="rounded-full bg-white/90 border border-amber-200 px-2.5 py-0.5 font-bold shadow-2xs"
            >
              {l.userName} ({l.leaveType === "REMOTE" ? "Online WFH" : "Đang nghỉ"})
            </span>
          ))}
        </div>
      )}

      {/* Den Den Mushi Báo Động */}
      {atRiskCheckins.length > 0 && (
        <div className="clay-kpi-peach rounded-xl px-3.5 py-2.5 flex flex-col gap-1.5">
          {atRiskCheckins.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 text-rose-950">
                <DenDenMushiIcon className="w-6 h-6 shrink-0" />
                <span>
                  <strong>Den Den Mushi — {c.user.name} gặp sóng lớn:</strong>{" "}
                  {c.note || "Cần Thuyền trưởng chi viện."}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSelectAssignee(c.user.id)}
                className="rounded-full bg-white/90 hover:bg-white text-rose-700 px-2.5 py-0.5 font-extrabold shadow-2xs cursor-pointer shrink-0"
              >
                Kiểm tra việc {c.user.name} →
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 5 Thẻ KPI gọn 1 hàng — bấm lọc tức thì */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => setQuickMode("OPEN")}
          className={`clay-kpi-sky rounded-[16px] px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer flex items-center justify-between gap-2 ${
            quickMode === "OPEN" ? "ring-2 ring-blue-500 ring-offset-1" : ""
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-blue-950 leading-tight">
                Đang chạy
              </div>
              <div className="text-[10px] font-semibold text-blue-700/80 truncate">
                Việc đang mở
              </div>
            </div>
          </div>
          <span className="font-display text-xl font-black text-slate-900 leading-none tabular-nums shrink-0">
            {openCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setQuickMode("WAITING")}
          className={`clay-kpi-lavender rounded-[16px] px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer flex items-center justify-between gap-2 ${
            quickMode === "WAITING" ? "ring-2 ring-violet-500 ring-offset-1" : ""
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-400 to-purple-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-violet-950 leading-tight">
                Chờ duyệt
              </div>
              <div className="text-[10px] font-semibold text-violet-700/80 truncate">
                Chờ QC
              </div>
            </div>
          </div>
          <span className="font-display text-xl font-black text-violet-900 leading-none tabular-nums shrink-0">
            {waitingReviewCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setQuickMode("OVERDUE")}
          className={`clay-kpi-peach rounded-[16px] px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer flex items-center justify-between gap-2 ${
            quickMode === "OVERDUE" ? "ring-2 ring-rose-500 ring-offset-1" : ""
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-400 to-red-500 text-white clay-squircle flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-rose-950 leading-tight">
                Quá hạn
              </div>
              <div className="text-[10px] font-semibold text-rose-700/80 truncate">
                Cần ưu tiên
              </div>
            </div>
          </div>
          <span className="font-display text-xl font-black text-rose-700 leading-none tabular-nums shrink-0">
            {overdueTasks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setQuickMode((cur) => (cur === "DONE" ? "OPEN" : "DONE"))}
          className={`clay-kpi-mint rounded-[16px] px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer flex items-center justify-between gap-2 ${
            quickMode === "DONE" ? "ring-2 ring-emerald-500 ring-offset-1" : ""
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <Check className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-emerald-950 leading-tight">
                Đã xong
              </div>
              <div className="text-[10px] font-semibold text-emerald-700/80 truncate">
                Hoàn thành
              </div>
            </div>
          </div>
          <span className="font-display text-xl font-black text-emerald-800 leading-none tabular-nums shrink-0">
            {doneCount}
          </span>
        </button>

        {learningOverview ? (
          <Link
            href="/knowledge"
            className="col-span-2 sm:col-span-1 clay-kpi-sun rounded-[16px] px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-amber-950 leading-tight truncate">
                  Luyện tập
                </div>
                <div className="text-[10px] font-semibold text-amber-800/80 truncate">
                  {learningOverview.membersCompletedAllCount}/
                  {learningOverview.membersCount} đạt chuẩn
                </div>
              </div>
            </div>
            <span className="font-display text-xl font-black text-amber-900 leading-none tabular-nums shrink-0">
              {learningOverview.overallMandatoryPercent}%
            </span>
          </Link>
        ) : (
          <Link
            href="/outputs?readiness=NEEDS_REVIEW"
            className="col-span-2 sm:col-span-1 clay-kpi-sun rounded-[16px] px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-amber-950 leading-tight">
                  Duyệt Output
                </div>
                <div className="text-[10px] font-semibold text-amber-800/80 truncate">
                  Hàng chờ QC
                </div>
              </div>
            </div>
            <span className="font-display text-lg font-black text-amber-900 shrink-0">
              →
            </span>
          </Link>
        )}
      </div>

      {/* Biệt Đội 3D — mở ra ngay khi nhấn nút ⚓ Biệt đội trên thanh lệnh */}
      {showCrewPanel && (
        <div className="clay-card rounded-[20px] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-black text-slate-900">
              ⚓ Tải công việc &amp; Biệt đội 3D ({crewCards.length} thành viên)
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowShipDeck((v) => !v)}
                className="clay-kpi-sun rounded-full px-3 py-1 text-xs font-extrabold text-amber-950 transition cursor-pointer"
              >
                {showShipDeck ? "Ẩn boong 3D" : "⛵ Boong Sunny 3D"}
              </button>
              <button
                type="button"
                onClick={() => setShowCrewPanel(false)}
                className="clay-pill rounded-full hover:bg-blue-50/70 px-3 py-1 text-xs font-extrabold text-slate-600 transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
          <MotivationalQuoteWidget toneMode={leaderTone} compact />
          <Pirate3DCrewCardGrid
            cards={crewCards}
            selectedUserId={selectedAssigneeId}
            onSelectMember={handleSelectAssignee}
          />
          {showShipDeck && (
            <Pirate3DCrewStage
              members={crew3DMembers}
              selectedUserId={selectedAssigneeId}
              onSelectMember={handleSelectAssignee}
              heightClassName="h-[265px] sm:h-[305px]"
            />
          )}
        </div>
      )}

      {/* Khay Đơn Order từ Phòng ban khác chờ Leader check & giao PIC */}
      {pendingExternalOrders.length > 0 && (
        <div
          data-testid="leader-pending-orders-inbox"
          className="bg-white rounded-2xl border-2 border-orange-300 shadow-sm p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-orange-950">
                  📥 Đơn Order phòng ban ngoài chờ Leader check &amp; giao PIC (
                  {pendingExternalOrders.length})
                </h2>
                <p className="text-[11px] text-orange-800/80">
                  Kiểm tra yêu cầu chi tiết từng ảnh, chọn thành viên PIC phụ trách và
                  duyệt giao việc ngay tại đây.
                </p>
              </div>
            </div>

            <Link
              href="/media-orders?tab=OUTSIDE_TEAM"
              className="rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-900 px-3 py-1.5 text-xs font-bold whitespace-nowrap"
            >
              Mở toàn bộ Đơn Ngoài Team →
            </Link>
          </div>

          <div className="space-y-2">
            {(showAllPendingOrders
              ? pendingExternalOrders.slice(0, 12)
              : pendingExternalOrders.slice(0, 3)
            ).map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl border border-orange-200/80 bg-orange-50/40 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-black rounded bg-slate-900 text-amber-300 px-2 py-0.5">
                      {ord.code}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                      <Building2 className="w-3 h-3" />
                      {ord.externalDepartment || "Ngoài team"}
                    </span>
                    {ord.externalSenderName && (
                      <span className="inline-flex items-center gap-1 rounded bg-white border border-orange-200 px-1.5 py-0.5 text-[11px] font-semibold text-orange-900">
                        <User className="w-3 h-3" />
                        {ord.externalSenderName}
                      </span>
                    )}
                    {ord.isRushOrder && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 border border-rose-200 px-1.5 py-0.5 text-[10.5px] font-extrabold text-rose-700">
                        <AlertTriangle className="w-3 h-3" />
                        Gấp &lt; 7 ngày
                      </span>
                    )}
                    <TaskStatusBadge status={ord.status} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCheckingOrderId(ord.id)}
                    className="text-left font-extrabold text-slate-900 hover:text-blue-700 line-clamp-1 cursor-pointer"
                  >
                    {ord.title}
                  </button>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                    <span>
                      {TASK_TYPE_META[ord.taskType]?.label} •{" "}
                      <strong>{ord.quantity}</strong>{" "}
                      {ord.taskType === "MEDIA_VIDEO" ? "video" : "ảnh/sp"}
                    </span>
                    <span>•</span>
                    <span>Deadline: {formatVnDateTime(ord.dueAt)}</span>
                    {ord.externalContact && (
                      <>
                        <span>•</span>
                        <span>Liên hệ: {ord.externalContact}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid={`leader-inbox-check-${ord.code}`}
                    onClick={() => setCheckingOrderId(ord.id)}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Check &amp; Giao PIC
                  </button>
                </div>
              </div>
            ))}
            {pendingExternalOrders.length > 3 && (
              <div className="flex justify-center pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowAllPendingOrders((v) => !v)}
                  className="text-xs font-bold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
                >
                  {showAllPendingOrders
                    ? "Thu gọn bớt"
                    : `Xem thêm ${Math.min(9, pendingExternalOrders.length - 3)} đơn chờ khác`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bảng Nhiệm vụ chính */}
      <div
        ref={listSectionRef}
        className="clay-card rounded-[20px] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <LogPose3DIcon className="w-5 h-5 shrink-0" />
            <h2 className="font-display text-sm sm:text-[15px] font-black text-slate-900">
              Nhiệm vụ ({filteredTasks.length})
            </h2>
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {quickMode === "OPEN"
                ? "Đang chạy"
                : quickMode === "WAITING"
                  ? "Chờ duyệt"
                  : quickMode === "OVERDUE"
                    ? "Quá hạn"
                    : quickMode === "DONE"
                      ? "Đã xong"
                      : quickMode === "OUTSIDE"
                        ? "Ngoài team"
                        : "Tất cả"}
            </span>
            <button
              type="button"
              onClick={() =>
                setQuickMode((cur) => (cur === "OUTSIDE" ? "OPEN" : "OUTSIDE"))
              }
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                quickMode === "OUTSIDE"
                  ? "bg-orange-600 text-white"
                  : "bg-orange-50 text-orange-800 hover:bg-orange-100"
              }`}
            >
              📋 Ngoài team ({outsideDeptCount})
            </button>
            {quickMode !== "ALL" && (
              <button
                type="button"
                onClick={() => setQuickMode("ALL")}
                className="rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-0.5 text-[11px] font-bold cursor-pointer"
              >
                Tất cả ({tasks.length})
              </button>
            )}
            {selectedAssigneeName && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 text-amber-900 px-2 py-0.5 text-[11px] font-bold">
                {selectedAssigneeName}
                <button
                  type="button"
                  onClick={() => setSelectedAssigneeId("ALL")}
                  className="hover:text-slate-950 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-44">
              <Search className="w-3.5 h-3.5 text-blue-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã, tiêu đề..."
                className="w-full h-8 rounded-xl border border-blue-100 bg-[#F7FAFF] focus:bg-white pl-8 pr-2.5 text-xs focus:border-blue-400 focus:outline-none"
              />
            </div>

            <div className="w-40">
              <FilterSelectDropdown
                ariaLabel="Lọc theo dự án"
                value={selectedProjectId}
                onChange={setSelectedProjectId}
                buttonClassName="border-blue-100 bg-white text-slate-700 hover:border-blue-300"
                options={[
                  { value: "ALL", label: "Tất cả Hải đồ" },
                  ...(hasNoProjectTasks
                    ? [{ value: "__NO_PROJECT__", label: NO_PROJECT_LABEL }]
                    : []),
                  ...projects.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
            </div>

            <div className="inline-flex rounded-xl bg-[#EEF4FC] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("TABLE")}
                title="Xem dạng bảng gọn"
                className={`rounded-lg p-1.5 cursor-pointer transition ${
                  viewMode === "TABLE"
                    ? "clay-nav-active"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("GRID")}
                title="Xem dạng thẻ"
                className={`rounded-lg p-1.5 cursor-pointer transition ${
                  viewMode === "GRID"
                    ? "clay-nav-active"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Không có nhiệm vụ nào khớp bộ lọc hiện tại.
          </div>
        ) : viewMode === "TABLE" ? (
          <>
          <div className="overflow-x-auto border border-amber-200/80 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-50/70 border-b border-amber-200/80 text-[10.5px] uppercase text-amber-900/70">
                  <th className="py-2 px-3">Nhiệm vụ</th>
                  <th className="py-2 px-2.5 w-[150px]">Hải đồ</th>
                  <th className="py-2 px-2.5 w-[150px]">Thuyền viên</th>
                  <th className="py-2 px-2.5 w-[170px]">Trạng thái</th>
                  <th className="py-2 px-2.5 w-[100px]">Hạn</th>
                  <th className="py-2 px-3 w-[120px] text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {displayedTasks.map((t) => {
                  const overdue = isTaskOverdue(t);
                  const latestAsset = t.assets[0];
                  const savedAi = parseSavedAiQcResult(t.lastAiQcJson);
                  const canApproveRow =
                    !t.isTrackingOnly &&
                    (t.status === "WAITING_APPROVAL" || t.status === "BRIEF_REVIEW");
                  const childPosts = t.isTrackingOnly
                    ? (t.childTasks ?? []).filter(
                        (c) =>
                          !c.isMediaOrder &&
                          c.taskType !== "MEDIA_IMAGE" &&
                          c.taskType !== "MEDIA_VIDEO"
                      )
                    : [];
                  const approvedChildPosts = childPosts.filter(
                    (c) =>
                      c.status === "APPROVED_FINAL" ||
                      c.status === "PUBLISHED" ||
                      c.status === "DONE"
                  ).length;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setActiveTaskId(t.id)}
                      className={`hover:bg-amber-50/40 cursor-pointer ${
                        overdue ? "bg-rose-50/40" : ""
                      }`}
                    >
                      <td className="py-2 px-3 max-w-[340px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200/70 rounded px-1.5 py-0.5 shrink-0 leading-none">
                            {t.code}
                          </span>
                          {t.isTrackingOnly && (
                            <span
                              title="Phiếu giao việc theo dõi — không duyệt Output trực tiếp"
                              className="rounded bg-sky-50 border border-sky-200 text-sky-800 px-1.5 py-0.5 text-[10px] font-bold shrink-0 leading-none"
                            >
                              📋 Giao việc
                            </span>
                          )}
                          <span
                            className="font-semibold text-slate-900 truncate text-[12.5px]"
                            title={t.title}
                          >
                            {t.title}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <PlatformLogo platform={t.platform} size="xs" />
                          <span className="truncate">
                            {TASK_TYPE_META[t.taskType]?.label} •{" "}
                            {t.publishChannel ||
                              getPlatformChannelMeta(t.platform).displayLabel}
                            {t.isMediaOrder
                              ? ` • ${t.quantity} ${t.taskType === "MEDIA_VIDEO" ? "video" : "ảnh"}`
                              : t.isTrackingOnly && (childPosts.length > 0 || t.quantity > 1)
                                ? ` • ${childPosts.length}${
                                    t.quantity > 1 ? `/${t.quantity}` : ""
                                  } bài (${approvedChildPosts} duyệt)`
                                : ""}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5">
                        <span
                          className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-700 max-w-[140px]"
                          title={t.project.name}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: t.project.color }}
                          />
                          <span className="truncate">{t.project.name}</span>
                        </span>
                      </td>
                      <td
                        className="py-2 px-2.5 text-xs font-semibold text-slate-700"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-[140px]">
                          <MultiAssigneePicker
                            users={users}
                            value={getTaskAssigneeIds(t)}
                            disabled={assigningId === t.id}
                            compact
                            highlightEmpty={
                              t.isOutsideDepartment || t.status === "BRIEF_REVIEW"
                            }
                            usePortal
                            popoverAlign="right"
                            placeholder="+ Chọn PIC"
                            onChange={(nextIds) => void handleAssignRowPic(t, nextIds)}
                          />
                        </div>
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <TaskStatusBadge status={t.status} />
                          {savedAi && (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold ${
                                savedAi.result.score >= 80
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : savedAi.result.score >= 60
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-rose-200 bg-rose-50 text-rose-700"
                              }`}
                            >
                              <Bot className="w-2.5 h-2.5" />
                              {savedAi.result.score}đ
                            </span>
                          )}
                          {overdue && (
                            <span className="rounded bg-rose-600 text-white px-1.5 py-0.5 text-[10px] font-bold">
                              Trễ
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-2 px-2.5 whitespace-nowrap text-[11.5px] tabular-nums ${
                          overdue ? "text-rose-600 font-bold" : "text-slate-500"
                        }`}
                      >
                        {formatVnDateTime(t.dueAt ?? t.scheduledPublishAt)}
                      </td>
                      <td
                        className="py-2 px-3 whitespace-nowrap text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canApproveRow &&
                            (t.status === "BRIEF_REVIEW" &&
                            (t.isOutsideDepartment ||
                              getTaskAssigneeIds(t).length === 0) ? (
                              <button
                                type="button"
                                onClick={() => setCheckingOrderId(t.id)}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ClipboardCheck className="w-3 h-3" />
                                Giao
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={quickApprovingId === t.id}
                                onClick={(e) => void handleQuickApproveRow(e, t)}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                {quickApprovingId === t.id ? "..." : "Duyệt"}
                              </button>
                            ))}
                          {latestAsset &&
                            (isInlineUploadedMedia(latestAsset.url) ||
                            isUploadedVideoAssetPath(latestAsset.url) ? (
                              <button
                                type="button"
                                onClick={() => setActiveTaskId(t.id)}
                                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-sky-600 hover:underline cursor-pointer"
                              >
                                {isUploadedVideoAssetPath(latestAsset.url)
                                  ? "Video"
                                  : "Ảnh"}
                              </button>
                            ) : (
                              <a
                                href={latestAsset.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-sky-600 hover:underline"
                              >
                                Mở
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredTasks.length > visibleLimit && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 25)}
                className="rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                Xem thêm (+{Math.min(25, filteredTasks.length - visibleLimit)})
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(filteredTasks.length)}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Hiện tất cả ({filteredTasks.length})
              </button>
            </div>
          )}
          </>
        ) : (
          <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {displayedTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onSelect={(t) => setActiveTaskId(t.id)}
              />
            ))}
          </div>
          {filteredTasks.length > visibleLimit && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 25)}
                className="rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                Xem thêm (+{Math.min(25, filteredTasks.length - visibleLimit)})
              </button>
            </div>
          )}
          </>
        )}
      </div>

      <CreateTaskModal
        key={`leader-create-${createOrderMode}-${createOpen ? "open" : "closed"}`}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        projects={projects}
        users={users}
        initialCapacity={capacity}
        currentUserId={currentUserId}
        defaultOrderMode={createOrderMode}
        onCreated={(newTask) => setTasks((prev) => [newTask, ...prev])}
      />

      <LeaderOrderCheckModal
        task={checkingOrder}
        users={users}
        capacity={capacity}
        onClose={() => setCheckingOrderId(null)}
        onUpdated={handleTaskUpdated}
        onOpenFullDrawer={(id) => setActiveTaskId(id)}
      />

      <TaskDrawer
        taskId={activeTaskId}
        currentUserId={currentUserId}
        currentUserRole="LEADER"
        onClose={() => setActiveTaskId(null)}
        onUpdated={handleTaskUpdated}
        onDeleted={handleTaskDeleted}
        onDuplicated={(dup) => setTasks((prev) => [dup, ...prev])}
      />
    </div>
  );
}
