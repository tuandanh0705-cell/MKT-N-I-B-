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
import { isInlineUploadedMedia } from "@/lib/inline-media";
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
import { DenDenMushiIcon, LogPose3DIcon, Pirate3DCharacterCutout, PirateAvatar, SunnyShipIllustration } from "@/components/pirate-art";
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
  const listSectionRef = useRef<HTMLDivElement>(null);

  const waitingReviewCount = tasks.filter(
    (t) => t.status === "WAITING_APPROVAL" || t.status === "BRIEF_REVIEW"
  ).length;
  const overdueTasks = tasks.filter((t) => isTaskOverdue(t));
  const outsideDeptCount = tasks.filter((t) => Boolean(t.isOutsideDepartment)).length;
  const pendingExternalOrders = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            Boolean(t.isOutsideDepartment) &&
            t.status !== "DONE" &&
            t.status !== "PUBLISHED" &&
            (t.status === "BRIEF_REVIEW" || getTaskAssignees(t).length === 0)
        )
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
    [tasks]
  );
  const checkingOrder = useMemo(
    () =>
      checkingOrderId
        ? tasks.find((t) => t.id === checkingOrderId) || null
        : null,
    [checkingOrderId, tasks]
  );
  const atRiskCheckins = todayCheckins.filter((c) => c.status === "AT_RISK");
  const doneCount = tasks.filter(
    (t) =>
      t.status === "APPROVED_FINAL" ||
      t.status === "PUBLISHED" ||
      t.status === "DONE"
  ).length;

  const selectedAssigneeName =
    users.find((u) => u.id === selectedAssigneeId)?.name || null;
  const leaderUser = users.find((u) => u.role === "LEADER");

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
    <div className="space-y-5">
      {/* Hero Banner Boong Thuyền Trưởng — Phong cách Sunny Clay 3D */}
      <div className="clay-hero rounded-[28px] px-4 py-4 sm:px-6 sm:py-5 relative overflow-visible">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-5 min-w-0">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 flex items-center justify-center rounded-[24px] bg-white/70 border border-white shadow-[0_10px_20px_-8px_rgba(37,99,235,0.22),inset_0_2px_4px_rgba(255,255,255,1)]">
              <Pirate3DCharacterCutout
                name={leaderUser?.name || "Hương"}
                scope="LEADER"
                pirateCharacter={leaderUser?.pirateCharacter}
                className="w-[88px] h-[88px] sm:w-[104px] sm:h-[104px] -mt-3 animate-pirate-bob"
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/80 border border-white px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700 shadow-2xs">
                <span>☀️ {todayDate}</span>
                <span>•</span>
                <span>
                  {todayCheckins.length}/
                  {users.filter((u) => u.role === "MEMBER").length} đã check-in
                </span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-black text-slate-900 leading-tight">
                {leaderIcon ? `${leaderIcon} ` : ""}
                {tone.leaderDeckTitle}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                Tổng quan tiến độ Hải đồ, duyệt Output &amp; điều phối Băng Mũ Rơm hôm nay.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="leader-create-task-btn"
                  onClick={() => {
                    setCreateOrderMode("TASK");
                    setCreateOpen(true);
                  }}
                  className="clay-btn-primary rounded-2xl px-4 py-2 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {tone.assignBtnLabel.replace(/^\+\s*/, "")}
                </button>
                <button
                  type="button"
                  data-testid="leader-create-adhoc-btn"
                  onClick={() => {
                    setCreateOrderMode("ADHOC");
                    setCreateOpen(true);
                  }}
                  className="clay-kpi-sun rounded-2xl px-3.5 py-2 text-xs font-extrabold text-amber-950 hover:brightness-98 inline-flex items-center gap-1.5 transition hover:-translate-y-0.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  Việc ngoài / Sự kiện
                </button>
                <Link
                  href="/outputs?readiness=NEEDS_REVIEW"
                  className="clay-pill rounded-2xl px-3.5 py-2 text-xs font-extrabold text-blue-800 hover:bg-blue-50/70 inline-flex items-center gap-1.5 transition hover:-translate-y-0.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  Duyệt QC ({waitingReviewCount})
                </Link>
              </div>
            </div>
          </div>

          <div className="hidden lg:flex items-center justify-center shrink-0 pr-2">
            <SunnyShipIllustration className="w-28 h-28 animate-float-slow" />
          </div>
        </div>
      </div>

      <BirthdayCelebrationBanner
        todayBirthdays={todayBirthdays}
        currentUserId={currentUserId}
      />

      {todayLeaves.length > 0 && (
        <div className="clay-kpi-sun rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-amber-950">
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
        <div className="clay-kpi-peach rounded-2xl px-4 py-3 flex flex-col gap-1.5">
          {atRiskCheckins.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2.5 text-rose-950">
                <DenDenMushiIcon className="w-7 h-7 shrink-0" />
                <span>
                  <strong>Den Den Mushi — {c.user.name} gặp sóng lớn:</strong>{" "}
                  {c.note || "Cần Thuyền trưởng chi viện."}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSelectAssignee(c.user.id)}
                className="rounded-full bg-white/90 hover:bg-white text-rose-700 px-3 py-1 font-extrabold shadow-2xs cursor-pointer shrink-0"
              >
                Kiểm tra việc {c.user.name} →
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 5 Thẻ KPI Pastel Clay kiểu Ảnh 3 — Bấm lọc tức thì */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setQuickMode("OPEN")}
          className={`clay-kpi-sky rounded-[22px] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
            quickMode === "OPEN" ? "ring-2 ring-blue-500 ring-offset-2" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </span>
            <span className="font-display text-2xl font-black text-slate-900 leading-none">
              {tasks.filter((t) => t.status !== "DONE" && t.status !== "PUBLISHED").length}
            </span>
          </div>
          <div className="mt-2.5 text-xs font-extrabold text-blue-950">
            Đang chạy
          </div>
          <div className="text-[10.5px] font-semibold text-blue-700/80">
            Hải trình đang mở
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQuickMode("WAITING")}
          className={`clay-kpi-lavender rounded-[22px] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
            quickMode === "WAITING" ? "ring-2 ring-violet-500 ring-offset-2" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-violet-400 to-purple-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4" />
            </span>
            <span className="font-display text-2xl font-black text-violet-900 leading-none">
              {waitingReviewCount}
            </span>
          </div>
          <div className="mt-2.5 text-xs font-extrabold text-violet-950">
            Chờ duyệt
          </div>
          <div className="text-[10.5px] font-semibold text-violet-700/80">
            Brief &amp; Output chờ QC
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQuickMode("OVERDUE")}
          className={`clay-kpi-peach rounded-[22px] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
            quickMode === "OVERDUE" ? "ring-2 ring-rose-500 ring-offset-2" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-rose-400 to-red-500 text-white clay-squircle flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <span className="font-display text-2xl font-black text-rose-700 leading-none">
              {overdueTasks.length}
            </span>
          </div>
          <div className="mt-2.5 text-xs font-extrabold text-rose-950">
            Quá hạn
          </div>
          <div className="text-[10.5px] font-semibold text-rose-700/80">
            Cần ưu tiên hỗ trợ
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQuickMode((cur) => (cur === "DONE" ? "OPEN" : "DONE"))}
          className={`clay-kpi-mint rounded-[22px] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
            quickMode === "DONE" ? "ring-2 ring-emerald-500 ring-offset-2" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <Check className="w-4 h-4" />
            </span>
            <span className="font-display text-2xl font-black text-emerald-800 leading-none">
              {doneCount}
            </span>
          </div>
          <div className="mt-2.5 text-xs font-extrabold text-emerald-950">
            Đã xong
          </div>
          <div className="text-[10.5px] font-semibold text-emerald-700/80">
            Cập bến hoàn thành
          </div>
        </button>

        {learningOverview ? (
          <Link
            href="/knowledge"
            className="col-span-2 sm:col-span-1 clay-kpi-sun rounded-[22px] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 block"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </span>
              <span className="font-display text-2xl font-black text-amber-900 leading-none">
                {learningOverview.overallMandatoryPercent}%
              </span>
            </div>
            <div className="mt-2.5 text-xs font-extrabold text-amber-950">
              Khu Luyện Tập
            </div>
            <div className="text-[10.5px] font-semibold text-amber-800/80">
              {learningOverview.membersCompletedAllCount}/
              {learningOverview.membersCount} hoàn thành hết
            </div>
          </Link>
        ) : (
          <Link
            href="/outputs?readiness=NEEDS_REVIEW"
            className="col-span-2 sm:col-span-1 clay-kpi-sun rounded-[22px] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 block"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <span className="font-display text-lg font-black text-amber-900">
                →
              </span>
            </div>
            <div className="mt-2.5 text-xs font-extrabold text-amber-950">
              Duyệt Output
            </div>
            <div className="text-[10.5px] font-semibold text-amber-800/80">
              Mở hàng chờ QC
            </div>
          </Link>
        )}
      </div>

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
            {pendingExternalOrders.slice(0, 6).map((ord) => {
              const picIds = getTaskAssigneeIds(ord);
              return (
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

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="w-44">
                      <MultiAssigneePicker
                        users={users}
                        value={picIds}
                        disabled={assigningId === ord.id}
                        compact
                        highlightEmpty
                        usePortal
                        popoverAlign="right"
                        placeholder="+ Chọn PIC nhanh"
                        testId={`leader-inbox-pic-${ord.code}`}
                        onChange={(nextIds) => void handleAssignRowPic(ord, nextIds)}
                      />
                    </div>
                    <button
                      type="button"
                      data-testid={`leader-inbox-check-${ord.code}`}
                      onClick={() => setCheckingOrderId(ord.id)}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Check &amp; Giao PIC
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Biệt Đội Mũ Rơm (thu gọn gọn gàng mặc định để bảng Nhiệm vụ lên ngay trên màn hình) */}
      <div className="clay-card rounded-[24px] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-black text-slate-900">
              ⚓ Biệt đội 3D ({crewCards.length} thành viên)
            </h2>
            {selectedAssigneeName && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 text-amber-900 px-2.5 py-0.5 text-[11px] font-bold">
                Đang lọc: {selectedAssigneeName}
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
          <div className="flex items-center gap-2">
            {showCrewPanel && (
              <button
                type="button"
                onClick={() => setShowShipDeck((v) => !v)}
                className="clay-kpi-sun rounded-full px-3 py-1 text-xs font-extrabold text-amber-950 transition hover:-translate-y-0.5 cursor-pointer"
              >
                {showShipDeck ? "Ẩn boong 3D" : "⛵ Boong Sunny 3D"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCrewPanel((v) => !v)}
              className="clay-pill rounded-full hover:bg-blue-50/70 px-3.5 py-1 text-xs font-extrabold text-blue-800 transition cursor-pointer"
            >
              {showCrewPanel ? "Thu gọn" : "Xem tải công việc & 3D"}
            </button>
          </div>
        </div>

        {showCrewPanel && (
          <>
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
          </>
        )}
      </div>

      {/* Bảng Nhiệm vụ chính */}
      <div
        ref={listSectionRef}
        className="clay-card rounded-[26px] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <LogPose3DIcon className="w-6 h-6 shrink-0" />
            <h2 className="font-display text-base font-black text-slate-900">
              Nhiệm vụ toàn băng ({filteredTasks.length})
            </h2>
            {selectedAssigneeName && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 text-amber-900 px-2.5 py-0.5 text-xs font-bold">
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

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-4 h-4 text-blue-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã, tiêu đề..."
                className="w-full h-9 rounded-2xl border border-blue-100 bg-[#F7FAFF] focus:bg-white pl-9 pr-3 text-xs sm:text-sm focus:border-blue-400 focus:outline-none shadow-sm"
              />
            </div>

            <div className="w-44">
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

            <div className="inline-flex rounded-2xl bg-[#EEF4FC] p-1">
              <button
                type="button"
                onClick={() => setViewMode("TABLE")}
                title="Xem dạng bảng gọn"
                className={`rounded-xl p-1.5 cursor-pointer transition ${
                  viewMode === "TABLE"
                    ? "clay-nav-active"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("GRID")}
                title="Xem dạng thẻ"
                className={`rounded-xl p-1.5 cursor-pointer transition ${
                  viewMode === "GRID"
                    ? "clay-nav-active"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Bỏ lặp 3 pill đã có trên thanh KPI — chỉ giữ nút chuyển bổ sung (Ngoài team / Tất cả) + nút mở Hàng đợi Output */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-semibold mr-0.5">
              Đang xem:{" "}
              <strong className="text-slate-900">
                {quickMode === "OPEN"
                  ? "Đang chạy"
                  : quickMode === "WAITING"
                    ? "Chờ duyệt"
                    : quickMode === "OVERDUE"
                      ? "Quá hạn"
                      : quickMode === "DONE"
                        ? "Đã xong"
                        : quickMode === "OUTSIDE"
                          ? "Đơn ngoài team"
                          : "Tất cả"}
              </strong>
            </span>
            <button
              type="button"
              onClick={() =>
                setQuickMode((cur) => (cur === "OUTSIDE" ? "OPEN" : "OUTSIDE"))
              }
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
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
                className="rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 text-xs font-bold cursor-pointer"
              >
                Xem tất cả ({tasks.length})
              </button>
            )}
          </div>

          {waitingReviewCount > 0 && (
            <Link
              href="/outputs?readiness=NEEDS_REVIEW"
              className="rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5 text-rose-600" />
              Mở hàng đợi Duyệt Output ({waitingReviewCount}) →
            </Link>
          )}
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Không có nhiệm vụ nào khớp bộ lọc hiện tại.
          </div>
        ) : viewMode === "TABLE" ? (
          <>
          <div className="overflow-x-auto border border-amber-200/80 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-amber-50/70 border-b border-amber-200/80 text-[11px] uppercase text-amber-900/70">
                  <th className="py-2.5 px-3">Mã</th>
                  <th className="py-2.5 px-3">Nhiệm vụ</th>
                  <th className="py-2.5 px-3">Hải đồ</th>
                  <th className="py-2.5 px-3">Thuyền viên</th>
                  <th className="py-2.5 px-3">Trạng thái &amp; AI</th>
                  <th className="py-2.5 px-3">Hạn</th>
                  <th className="py-2.5 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {displayedTasks.map((t) => {
                  const overdue = isTaskOverdue(t);
                  const latestAsset = t.assets[0];
                  const savedAi = parseSavedAiQcResult(t.lastAiQcJson);
                  const canApproveRow =
                    t.status === "WAITING_APPROVAL" || t.status === "BRIEF_REVIEW";
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setActiveTaskId(t.id)}
                      className={`hover:bg-amber-50/40 cursor-pointer ${
                        overdue ? "bg-rose-50/40" : ""
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono text-xs font-bold text-amber-900 whitespace-nowrap">
                        {t.code}
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="font-semibold text-slate-900 truncate">
                          {t.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <PlatformLogo platform={t.platform} size="xs" />
                          <span className="truncate">
                            {TASK_TYPE_META[t.taskType]?.label} •{" "}
                            {t.publishChannel ||
                              getPlatformChannelMeta(t.platform).displayLabel}
                            {t.isMediaOrder
                              ? ` • ${t.quantity} ${t.taskType === "MEDIA_VIDEO" ? "video" : "ảnh"}`
                              : ""}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: t.project.color }}
                          />
                          {t.project.name}
                        </span>
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap text-xs font-semibold text-slate-700 min-w-[165px]"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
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
                        className={`py-2.5 px-3 whitespace-nowrap text-xs ${
                          overdue ? "text-rose-600 font-bold" : "text-slate-500"
                        }`}
                      >
                        {formatVnDateTime(t.dueAt ?? t.scheduledPublishAt)}
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {canApproveRow &&
                            (t.status === "BRIEF_REVIEW" &&
                            (t.isOutsideDepartment ||
                              getTaskAssigneeIds(t).length === 0) ? (
                              <button
                                type="button"
                                onClick={() => setCheckingOrderId(t.id)}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ClipboardCheck className="w-3 h-3" />
                                Check &amp; Giao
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
                            (isInlineUploadedMedia(latestAsset.url) ? (
                              <button
                                type="button"
                                onClick={() => setActiveTaskId(t.id)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                              >
                                Xem ảnh
                              </button>
                            ) : (
                              <a
                                href={latestAsset.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline"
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
