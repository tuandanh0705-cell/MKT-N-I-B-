"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Camera,
  Check,
  ChevronDown,
  ExternalLink,
  EyeOff,
  FileSpreadsheet,
  Film,
  ListChecks,
  PenLine,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDeleteModal } from "@/components/confirm-delete-modal";
import { ContentArchiveModal } from "@/components/content-archive-modal";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import {
  TikTokEpisodeModal,
  type TikTokEpisodePrefill,
} from "@/components/tiktok-episode-modal";
import { useToast } from "@/components/toast-provider";
import {
  getAllowedContentStatusesForRole,
  getContentStatusDisplay,
} from "@/lib/content-plan";
import {
  getVnDateString,
  getVnTimeString,
  replaceVnDatePreservingTime,
} from "@/lib/dates";
import {
  countFilledScriptRows,
  normalizeMediaBriefItems,
  type MediaBriefItem,
} from "@/lib/media-brief";
import { getTaskAssigneeIds, isUserAssignedToTask } from "@/lib/task-assignees";
import { canUserDeleteTask, softDeleteTasksByIds } from "@/lib/task-delete";
import {
  getNextEpisodeNumberForSeries,
  getOrInitEpisodeVideoBriefItem,
  getSeriesBadgeClass,
  getTikTokOptions,
  normalizeTikTokEpisodeMeta,
  normalizeTikTokSeriesList,
  type TikTokSeriesItem,
} from "@/lib/tiktok-plan";
import type { SimpleProject, SimpleUser, TaskItem } from "@/types/crm";
import type { TaskStatus, UserRole } from "@/generated/prisma/client";

type TikTokBulkMode = "NONE" | "ARCHIVE" | "DELETE";
type TikTokSortMode = "TIME_DESC" | "TIME_ASC" | "EPISODE_ASC";

interface TikTokContentPlanPanelProps {
  project: SimpleProject;
  tiktokTasks: TaskItem[];
  archivedCount: number;
  archiveSyncTick: number;
  onArchivedCountSync: (count: number) => void;
  users: SimpleUser[];
  currentUserId: string;
  currentUserRole: UserRole;
  initialSeriesFilter?: string;
  createPrefill?: TikTokEpisodePrefill | null;
  onConsumeCreatePrefill?: () => void;
  onTaskUpdated: (updated: TaskItem) => void;
  onTaskDeleted: (taskId: string) => void;
  onTasksArchived: (archivedIds: string[]) => void;
  onTasksRestoredFromArchive: (restored: TaskItem[]) => void;
  onTasksAdded: (added: TaskItem[]) => void;
  onOpenScriptsMultiSheet: (taskIds: string[]) => void;
  onRequestVideoOrder: (task: TaskItem, briefItem: MediaBriefItem) => void;
}

export function TikTokContentPlanPanel({
  project,
  tiktokTasks,
  archivedCount,
  archiveSyncTick,
  onArchivedCountSync,
  users,
  currentUserId,
  currentUserRole,
  initialSeriesFilter = "ALL",
  createPrefill,
  onConsumeCreatePrefill,
  onTaskUpdated,
  onTaskDeleted,
  onTasksArchived,
  onTasksRestoredFromArchive,
  onTasksAdded,
  onOpenScriptsMultiSheet,
  onRequestVideoOrder,
}: TikTokContentPlanPanelProps) {
  const { showToast } = useToast();
  const seriesList = useMemo(
    () => normalizeTikTokSeriesList(project.contentMatrixJson),
    [project.contentMatrixJson]
  );
  const seriesMap = useMemo(
    () => new Map(seriesList.map((s) => [s.id, s])),
    [seriesList]
  );
  const tiktokOptions = useMemo(
    () => getTikTokOptions(project.overviewJson),
    [project.overviewJson]
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [seriesFilter, setSeriesFilter] = useState(initialSeriesFilter);
  const [prevInitSeries, setPrevInitSeries] = useState(initialSeriesFilter);
  if (prevInitSeries !== initialSeriesFilter) {
    setPrevInitSeries(initialSeriesFilter);
    setSeriesFilter(initialSeriesFilter);
  }
  const [industryFilter, setIndustryFilter] = useState("ALL");
  const [picFilter, setPicFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortMode, setSortMode] = useState<TikTokSortMode>("TIME_DESC");
  const [savingId, setSavingId] = useState<string | null>(null);

  // Chế độ gộp Ẩn / Xóa
  const [bulkMode, setBulkMode] = useState<TikTokBulkMode>("NONE");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(
    null
  );
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const modeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[] | null>(
    null
  );
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);

  // Thêm nhanh 1 tập
  const [quickOpen, setQuickOpen] = useState(false);
  const [qDate, setQDate] = useState(() => getVnDateString());
  const [qSeriesId, setQSeriesId] = useState(seriesList[0]?.id || "");
  const [qTitle, setQTitle] = useState("");
  const [qHook, setQHook] = useState("");
  const [qFormat, setQFormat] = useState(
    tiktokOptions.formats[0] || "Quay & Dựng (VJ)"
  );
  const [creatingQuick, setCreatingQuick] = useState(false);

  // Modal chi tiết tập
  const [episodeModalOpen, setEpisodeModalOpen] = useState(
    Boolean(createPrefill)
  );
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<"BRIEF" | "SCRIPT">(
    "BRIEF"
  );
  const [activePrefill, setActivePrefill] =
    useState<TikTokEpisodePrefill | null>(createPrefill ?? null);

  // Mở modal tự động khi nhảy từ Series -> "+ Thêm tập"
  const [prevExternalPrefill, setPrevExternalPrefill] = useState(createPrefill);
  if (prevExternalPrefill !== createPrefill) {
    setPrevExternalPrefill(createPrefill);
    if (createPrefill) {
      setEditingTask(null);
      setActivePrefill(createPrefill);
      setModalInitialTab("BRIEF");
      setEpisodeModalOpen(true);
    }
  }

  function computeModeMenuPos() {
    const btn = modeBtnRef.current;
    if (!btn || typeof window === "undefined") return null;
    const rect = btn.getBoundingClientRect();
    const menuWidth = Math.min(240, window.innerWidth - 24);
    const preferredLeft =
      window.innerWidth >= 640 ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(
      12,
      Math.min(preferredLeft, window.innerWidth - menuWidth - 12)
    );
    return { top: rect.bottom + 6, left: clampedLeft };
  }

  useEffect(() => {
    if (!modeMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        modeMenuRef.current &&
        !modeMenuRef.current.contains(e.target as Node)
      ) {
        setModeMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setModeMenuOpen(false);
    }
    function handlePos() {
      const next = computeModeMenuPos();
      if (next) setMenuPos(next);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handlePos);
    window.addEventListener("scroll", handlePos, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handlePos);
      window.removeEventListener("scroll", handlePos, true);
    };
  }, [modeMenuOpen]);

  const activeTasks = useMemo(
    () => tiktokTasks.filter((t) => !t.archivedAt),
    [tiktokTasks]
  );

  const filteredEpisodes = useMemo(() => {
    const list = activeTasks.filter((t) => {
      const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
      if (seriesFilter !== "ALL") {
        if (seriesFilter === "NONE") {
          if (meta.seriesId) return false;
        } else if (meta.seriesId !== seriesFilter) {
          return false;
        }
      }
      if (
        industryFilter !== "ALL" &&
        !meta.industries.some(
          (ind) => ind.toLowerCase() === industryFilter.toLowerCase()
        )
      ) {
        return false;
      }
      if (picFilter === "MINE") {
        if (!isUserAssignedToTask(t, currentUserId)) return false;
      } else if (picFilter !== "ALL" && !isUserAssignedToTask(t, picFilter)) {
        return false;
      }
      if (statusFilter !== "ALL") {
        if (statusFilter === "AIRED") {
          if (!t.isAired && t.status !== "PUBLISHED") return false;
        } else if (t.status !== statusFilter) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          t.title.toLowerCase().includes(q) ||
          meta.hook.toLowerCase().includes(q) ||
          meta.storyline.toLowerCase().includes(q) ||
          (meta.seriesName || "").toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "EPISODE_ASC") {
        const aEp =
          normalizeTikTokEpisodeMeta(a.tiktokMetaJson).episodeNumber ?? 9999;
        const bEp =
          normalizeTikTokEpisodeMeta(b.tiktokMetaJson).episodeNumber ?? 9999;
        if (aEp !== bEp) return aEp - bEp;
      }
      const aTime = a.scheduledPublishAt
        ? new Date(a.scheduledPublishAt).getTime()
        : null;
      const bTime = b.scheduledPublishAt
        ? new Date(b.scheduledPublishAt).getTime()
        : null;
      if (sortMode === "TIME_ASC") {
        const aVal = aTime ?? Number.MAX_SAFE_INTEGER;
        const bVal = bTime ?? Number.MAX_SAFE_INTEGER;
        if (aVal !== bVal) return aVal - bVal;
      } else {
        if (aTime === null && bTime !== null) return -1;
        if (aTime !== null && bTime === null) return 1;
        if (aTime !== null && bTime !== null && bTime !== aTime) {
          return bTime - aTime;
        }
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    activeTasks,
    seriesFilter,
    industryFilter,
    picFilter,
    statusFilter,
    searchQuery,
    sortMode,
    currentUserId,
  ]);

  const selectableIds = useMemo(() => {
    if (bulkMode === "DELETE") {
      return filteredEpisodes
        .filter((t) => canUserDeleteTask(t, currentUserId, currentUserRole))
        .map((t) => t.id);
    }
    return filteredEpisodes.map((t) => t.id);
  }, [bulkMode, filteredEpisodes, currentUserId, currentUserRole]);

  function selectBulkMode(next: TikTokBulkMode) {
    setBulkMode(next);
    setSelectedIds([]);
    setModeMenuOpen(false);
  }

  function toggleRowSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function patchTaskInline(
    taskId: string,
    payload: Record<string, unknown>,
    toastMsg?: string
  ) {
    setSavingId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật được tập TikTok.", "error");
        return;
      }
      onTaskUpdated(data.task);
      if (toastMsg) showToast(toastMsg);
    } finally {
      setSavingId(null);
    }
  }

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!qTitle.trim()) return;
    setCreatingQuick(true);
    try {
      const matchedSeries = seriesList.find((s) => s.id === qSeriesId) || null;
      const nextEp = getNextEpisodeNumberForSeries(
        activeTasks,
        matchedSeries?.id
      );
      const meta = {
        seriesId: matchedSeries?.id || undefined,
        seriesName: matchedSeries?.name || undefined,
        industries: matchedSeries ? [...matchedSeries.industries] : [],
        episodeNumber: nextEp,
        hook: qHook.trim(),
        storyline: "",
        textOnScreen: "",
        ctaComment: "",
        audioSfx: "",
        verificationNote: "",
        settingFormat: qFormat,
      };
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          title: qTitle.trim(),
          platform: "TikTok",
          taskType: "CONTENT_SOCIAL",
          isMediaOrder: false,
          contentAngle: matchedSeries?.name || null,
          contentPillar: matchedSeries?.name || null,
          postFormat: qFormat,
          assigneeId: currentUserId,
          scheduledPublishAt: qDate ? `${qDate}T19:30:00+07:00` : null,
          description: qHook.trim() ? `Hook: ${qHook.trim()}` : null,
          status: "DRAFT",
          tiktokMetaJson: meta,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thêm được tập mới.", "error");
        return;
      }
      onTasksAdded([data.task]);
      setQTitle("");
      setQHook("");
      setQuickOpen(false);
      showToast(`Đã thêm Tập ${nextEp}: ${data.task.title}!`);
    } finally {
      setCreatingQuick(false);
    }
  }

  async function executeArchive(ids: string[]) {
    if (ids.length === 0 || archiving) return;
    setArchiving(true);
    try {
      const res = await fetch("/api/tasks/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ARCHIVE", taskIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không ẩn được tập đã chọn.", "error");
        return;
      }
      const archivedIds: string[] = Array.isArray(data.archivedIds)
        ? data.archivedIds
        : ids;
      onTasksArchived(archivedIds);
      setSelectedIds([]);
      showToast(`Đã ẩn ${archivedIds.length} tập vào Kho lưu trữ riêng!`);
    } finally {
      setArchiving(false);
    }
  }

  async function executeDelete(ids: string[]) {
    if (ids.length === 0) return;
    setDeleting(true);
    try {
      const { deletedIds } = await softDeleteTasksByIds(ids);
      for (const id of deletedIds) onTaskDeleted(id);
      setSelectedIds([]);
      if (deletedIds.length > 0) {
        showToast(`Đã chuyển ${deletedIds.length} tập vào Thùng rác.`);
      }
    } finally {
      setDeleting(false);
      setDeleteConfirmIds(null);
    }
  }

  return (
    <div data-testid="tiktok-content-plan-panel" className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border-2 border-sky-200/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            🎬 Kế hoạch nội dung TikTok ({filteredEpisodes.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {/* Nút gộp Chế độ (Ẩn / Xóa) */}
            <div ref={modeMenuRef} className="relative">
              <button
                ref={modeBtnRef}
                type="button"
                data-testid="tt-mode-btn"
                onClick={() => {
                  if (modeMenuOpen) {
                    setModeMenuOpen(false);
                  } else {
                    setMenuPos(computeModeMenuPos());
                    setModeMenuOpen(true);
                  }
                }}
                className={`rounded-xl border px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  bulkMode === "ARCHIVE"
                    ? "border-amber-600 bg-amber-600 text-white"
                    : bulkMode === "DELETE"
                      ? "border-rose-600 bg-rose-600 text-white"
                      : "border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800"
                }`}
              >
                {bulkMode === "ARCHIVE" ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : bulkMode === "DELETE" ? (
                  <Trash2 className="w-3.5 h-3.5" />
                ) : (
                  <ListChecks className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>
                  {bulkMode === "ARCHIVE"
                    ? "Chế độ: Ẩn"
                    : bulkMode === "DELETE"
                      ? "Chế độ: Xóa"
                      : "Chế độ"}
                </span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {modeMenuOpen && (
                <div
                  role="menu"
                  style={
                    menuPos
                      ? { top: `${menuPos.top}px`, left: `${menuPos.left}px` }
                      : undefined
                  }
                  className="fixed w-60 max-w-[calc(100vw-24px)] rounded-[22px] clay-popover p-1.5 z-50 space-y-1"
                >
                  <button
                    type="button"
                    onClick={() => selectBulkMode("ARCHIVE")}
                    className="w-full rounded-xl px-3 py-2 text-left hover:bg-amber-50 flex items-center justify-between text-xs font-extrabold text-slate-900 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <EyeOff className="w-3.5 h-3.5 text-amber-700" />
                      Ẩn (vào Kho lưu trữ)
                    </span>
                    {bulkMode === "ARCHIVE" && (
                      <Check className="w-4 h-4 text-amber-700" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectBulkMode("DELETE")}
                    className="w-full rounded-xl px-3 py-2 text-left hover:bg-rose-50 flex items-center justify-between text-xs font-extrabold text-slate-900 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                      Xóa (vào Thùng rác)
                    </span>
                    {bulkMode === "DELETE" && (
                      <Check className="w-4 h-4 text-rose-600" />
                    )}
                  </button>
                  {bulkMode !== "NONE" && (
                    <button
                      type="button"
                      onClick={() => selectBulkMode("NONE")}
                      className="w-full rounded-xl px-3 py-1.5 text-left hover:bg-slate-100 text-xs font-bold text-slate-600 inline-flex items-center gap-2 cursor-pointer border-t border-slate-100 mt-1 pt-2"
                    >
                      <X className="w-3.5 h-3.5" />
                      Thoát chế độ hiện tại
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setArchiveModalOpen(true)}
              className="rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5 text-slate-600" />
              Kho lưu trữ
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                  archivedCount > 0
                    ? "bg-amber-500 text-white"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {archivedCount}
              </span>
            </button>

            {filteredEpisodes.length > 0 && (
              <button
                type="button"
                data-testid="open-all-filtered-scripts-btn"
                onClick={() =>
                  onOpenScriptsMultiSheet(
                    filteredEpisodes.slice(0, 8).map((t) => t.id)
                  )
                }
                className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Mở Kịch bản ({Math.min(filteredEpisodes.length, 8)} tập)
              </button>
            )}

            <button
              type="button"
              data-testid="tt-quick-add-btn"
              onClick={() => setQuickOpen((v) => !v)}
              className="rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm tập nhanh
            </button>

            <button
              type="button"
              data-testid="tt-create-episode-btn"
              onClick={() => {
                setEditingTask(null);
                setActivePrefill(
                  seriesFilter !== "ALL" && seriesFilter !== "NONE"
                    ? { seriesId: seriesFilter }
                    : null
                );
                setModalInitialTab("BRIEF");
                setEpisodeModalOpen(true);
              }}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <PenLine className="w-3.5 h-3.5" />
              Tạo tập mới
            </button>
          </div>
        </div>

        {/* Banner Chế độ Ẩn / Xóa */}
        {bulkMode !== "NONE" && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              bulkMode === "ARCHIVE"
                ? "border-amber-200 bg-amber-50"
                : "border-rose-200 bg-rose-50"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => selectBulkMode("ARCHIVE")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ${
                    bulkMode === "ARCHIVE"
                      ? "bg-amber-600 text-white"
                      : "text-slate-600"
                  }`}
                >
                  Ẩn
                </button>
                <button
                  type="button"
                  onClick={() => selectBulkMode("DELETE")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ${
                    bulkMode === "DELETE"
                      ? "bg-rose-600 text-white"
                      : "text-slate-600"
                  }`}
                >
                  Xóa
                </button>
              </div>
              <span className="font-semibold text-slate-800">
                Đã chọn <strong>{selectedIds.length}</strong> /{" "}
                {selectableIds.length} tập
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {selectableIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === selectableIds.length
                        ? []
                        : selectableIds
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                >
                  {selectedIds.length === selectableIds.length
                    ? "Bỏ chọn hết"
                    : "Chọn tất cả"}
                </button>
              )}
              <button
                type="button"
                disabled={selectedIds.length === 0 || archiving || deleting}
                onClick={() =>
                  bulkMode === "ARCHIVE"
                    ? void executeArchive(selectedIds)
                    : setDeleteConfirmIds(selectedIds)
                }
                className={`rounded-lg px-3 py-1 text-[11px] font-extrabold text-white disabled:opacity-50 cursor-pointer ${
                  bulkMode === "ARCHIVE"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {bulkMode === "ARCHIVE"
                  ? `Ẩn đã chọn (${selectedIds.length})`
                  : `Xóa đã chọn (${selectedIds.length})`}
              </button>
              <button
                type="button"
                onClick={() => selectBulkMode("NONE")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
              >
                Thoát
              </button>
            </div>
          </div>
        )}

        {/* Form thêm tập nhanh */}
        {quickOpen && (
          <form
            onSubmit={handleQuickAdd}
            className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
          >
            <input
              type="date"
              value={qDate}
              onChange={(e) => setQDate(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5"
            />
            <select
              value={qSeriesId}
              onChange={(e) => setQSeriesId(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-semibold"
            >
              <option value="">Tập lẻ</option>
              {seriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              placeholder="Tên tập *"
              className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
            />
            <input
              type="text"
              value={qHook}
              onChange={(e) => setQHook(e.target.value)}
              placeholder="Hook 3–5s đầu (tùy chọn)..."
              className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
            />
            <select
              value={qFormat}
              onChange={(e) => setQFormat(e.target.value)}
              className="sm:col-span-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5"
            >
              {tiktokOptions.formats.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={creatingQuick}
              className="sm:col-span-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold px-2.5 py-1.5 cursor-pointer"
            >
              {creatingQuick ? "..." : "Thêm"}
            </button>
          </form>
        )}

        {/* Bộ lọc 6 ô gọn */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="relative col-span-2 sm:col-span-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên tập, hook..."
              className="w-full h-9 rounded-xl border border-slate-200 pl-8 pr-2.5 text-xs"
            />
          </div>
          <FilterSelectDropdown
            ariaLabel="Lọc theo Series"
            value={seriesFilter}
            onChange={setSeriesFilter}
            options={[
              { value: "ALL", label: "Tất cả Series" },
              { value: "NONE", label: "Tập lẻ (chưa gắn Series)" },
              ...seriesList.map((s) => ({
                value: s.id,
                label: `Series: ${s.name}`,
              })),
            ]}
          />
          <FilterSelectDropdown
            ariaLabel="Lọc theo Ngành"
            value={industryFilter}
            onChange={setIndustryFilter}
            options={[
              { value: "ALL", label: "Tất cả Ngành" },
              ...tiktokOptions.industries.map((ind) => ({
                value: ind,
                label: ind,
              })),
            ]}
          />
          <FilterSelectDropdown
            ariaLabel="Lọc theo PIC"
            value={picFilter}
            onChange={setPicFilter}
            options={[
              { value: "ALL", label: "Tất cả PIC" },
              { value: "MINE", label: "Tập của tôi" },
              ...users.map((u) => ({ value: u.id, label: u.name })),
            ]}
          />
          <FilterSelectDropdown
            ariaLabel="Lọc theo trạng thái"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "ALL", label: "Mọi trạng thái" },
              { value: "DRAFT", label: "Nháp" },
              { value: "BRIEF_REVIEW", label: "Duyệt Brief" },
              { value: "IN_PROGRESS", label: "Đang làm" },
              { value: "REQUESTER_REVIEW", label: "Chờ Order check" },
              { value: "WAITING_APPROVAL", label: "Chờ Leader duyệt" },
              { value: "REVISION_NEEDED", label: "Cần sửa lại" },
              { value: "APPROVED_FINAL", label: "Đã duyệt Final" },
              { value: "AIRED", label: "Đã Air / Đăng" },
              { value: "DONE", label: "Hoàn tất" },
            ]}
          />
          <FilterSelectDropdown
            ariaLabel="Chế độ sắp xếp"
            value={sortMode}
            onChange={(v) => setSortMode(v as TikTokSortMode)}
            buttonClassName="border-sky-200 bg-sky-50/70 text-sky-900 font-bold hover:border-sky-300"
            chevronClassName="text-sky-600"
            options={[
              { value: "TIME_DESC", label: "Muộn → Sớm" },
              { value: "TIME_ASC", label: "Sớm → Muộn" },
              { value: "EPISODE_ASC", label: "Theo số Tập" },
            ]}
          />
        </div>
      </div>

      {/* Empty state */}
      {filteredEpisodes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">
            Chưa có tập TikTok nào trong bộ lọc này
          </p>
          <p className="text-xs text-slate-500">
            Bấm <strong>Tạo tập mới</strong> hoặc <strong>Thêm tập nhanh</strong> để lên kế hoạch tập, Hook 3–5s và Kịch bản chi tiết 9 cột.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {filteredEpisodes.map((t) => {
              const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
              const series = meta.seriesId ? seriesMap.get(meta.seriesId) : null;
              const briefItems = normalizeMediaBriefItems(t.mediaBriefItemsJson);
              const filledRows =
                briefItems[0] ? countFilledScriptRows(briefItems[0]) : 0;
              const stMeta = getContentStatusDisplay(t.status, t.isAired);

              return (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {meta.episodeNumber && (
                          <span className="rounded-md bg-slate-900 text-amber-300 px-1.5 py-0.5 text-[10px] font-black">
                            Tập {meta.episodeNumber}
                          </span>
                        )}
                        {(series?.name || meta.seriesName) && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getSeriesBadgeClass(
                              series?.name || meta.seriesName || ""
                            )}`}
                          >
                            {series?.name || meta.seriesName}
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeClass}`}
                        >
                          {stMeta.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTask(t);
                          setActivePrefill(null);
                          setModalInitialTab("BRIEF");
                          setEpisodeModalOpen(true);
                        }}
                        className="text-left font-extrabold text-slate-900 hover:text-blue-700 cursor-pointer"
                      >
                        {t.title}
                      </button>
                      {meta.hook && (
                        <p className="text-[11px] text-rose-800 italic line-clamp-2">
                          🎣 {meta.hook}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onOpenScriptsMultiSheet([t.id])}
                      className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                    >
                      {filledRows > 0
                        ? `Kịch bản (${filledRows} cảnh)`
                        : "Viết kịch bản"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestVideoOrder(
                          t,
                          getOrInitEpisodeVideoBriefItem(t, series)
                        )
                      }
                      className="rounded-lg bg-amber-400 text-slate-950 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Camera className="w-3 h-3" />
                      Order Quay
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop 9-Column Clean Table */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[1060px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-left">
                    {bulkMode !== "NONE" && (
                      <th className="px-2.5 py-2.5 w-[42px] text-center">
                        {bulkMode === "ARCHIVE" ? "Ẩn" : "Xóa"}
                      </th>
                    )}
                    <th className="px-3 py-2.5 w-[130px]">Ngày / Giờ</th>
                    <th className="px-3 py-2.5 w-[145px]">Series</th>
                    <th className="px-3 py-2.5 w-[135px]">Ngành</th>
                    <th className="px-3 py-2.5">Tập &amp; Tên tập / Hook 3–5s</th>
                    <th className="px-3 py-2.5 w-[135px]">Bối cảnh / Format</th>
                    <th className="px-3 py-2.5 w-[125px] text-center">
                      Kịch bản
                    </th>
                    <th className="px-3 py-2.5 w-[118px]">Trạng thái</th>
                    <th className="px-3 py-2.5 w-[135px]">PIC</th>
                    <th className="px-3 py-2.5 w-[145px] text-right">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEpisodes.map((t, idx) => {
                    const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
                    const series = meta.seriesId
                      ? seriesMap.get(meta.seriesId)
                      : null;
                    const seriesLabel = series?.name || meta.seriesName || "";
                    const briefItems = normalizeMediaBriefItems(
                      t.mediaBriefItemsJson
                    );
                    const filledRows =
                      briefItems[0] ? countFilledScriptRows(briefItems[0]) : 0;
                    const pubDateVal = t.scheduledPublishAt
                      ? getVnDateString(new Date(t.scheduledPublishAt))
                      : "";
                    const pubTimeVal = t.scheduledPublishAt
                      ? getVnTimeString(t.scheduledPublishAt, "19:30")
                      : "19:30";
                    const canAct =
                      bulkMode === "ARCHIVE" ||
                      canUserDeleteTask(t, currentUserId, currentUserRole);
                    const checked = selectedIds.includes(t.id);
                    const rowBusy = savingId === t.id;

                    return (
                      <tr
                        key={t.id}
                        data-testid={`tiktok-episode-row-${idx + 1}`}
                        className={`align-top hover:bg-sky-50/25 transition ${
                          rowBusy ? "opacity-60" : ""
                        }`}
                      >
                        {bulkMode !== "NONE" && (
                          <td className="px-2.5 py-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!canAct}
                              checked={checked}
                              onChange={() => toggleRowSelect(t.id)}
                              className="rounded border-slate-300 cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="px-3 py-2.5 space-y-1">
                          <input
                            type="date"
                            value={pubDateVal}
                            onChange={(e) => {
                              const nextIso = e.target.value
                                ? replaceVnDatePreservingTime(
                                    typeof t.scheduledPublishAt === "string"
                                      ? t.scheduledPublishAt
                                      : t.scheduledPublishAt
                                        ? new Date(t.scheduledPublishAt).toISOString()
                                        : null,
                                    e.target.value,
                                    pubTimeVal
                                  )
                                : null;
                              void patchTaskInline(t.id, {
                                scheduledPublishAt: nextIso,
                              });
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold"
                          />
                          {pubDateVal && (
                            <div className="text-[10.5px] font-bold text-slate-500 pl-1">
                              ⏰ {pubTimeVal}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5">
                          <select
                            value={meta.seriesId || ""}
                            onChange={(e) => {
                              const nextSid = e.target.value;
                              const nextSeries = seriesMap.get(nextSid);
                              const nextMeta = {
                                ...meta,
                                seriesId: nextSid || undefined,
                                seriesName: nextSeries?.name || undefined,
                                industries:
                                  meta.industries.length > 0
                                    ? meta.industries
                                    : nextSeries?.industries || [],
                              };
                              void patchTaskInline(t.id, {
                                contentAngle: nextSeries?.name || null,
                                contentPillar: nextSeries?.name || null,
                                tiktokMetaJson: nextMeta,
                              });
                            }}
                            className={`w-full rounded-lg border px-2 py-1 text-[11px] font-extrabold cursor-pointer ${getSeriesBadgeClass(
                              seriesLabel
                            )}`}
                          >
                            <option value="">Tập lẻ</option>
                            {seriesList.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-3 py-2.5">
                          {meta.industries.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {meta.industries.map((ind) => (
                                <span
                                  key={ind}
                                  className="rounded-md bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
                                >
                                  {ind}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">
                              —
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTask(t);
                              setActivePrefill(null);
                              setModalInitialTab("BRIEF");
                              setEpisodeModalOpen(true);
                            }}
                            className="text-left group cursor-pointer block w-full"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {meta.episodeNumber && (
                                <span className="rounded bg-slate-900 text-amber-300 px-1.5 py-0.5 text-[10px] font-black shrink-0">
                                  Tập {meta.episodeNumber}
                                </span>
                              )}
                              <span className="font-extrabold text-slate-900 group-hover:text-blue-700 transition">
                                {t.title}
                              </span>
                            </div>
                            {meta.hook ? (
                              <p className="text-[11px] text-rose-800/90 mt-1 line-clamp-2 leading-snug">
                                <strong>🎣 Hook:</strong> {meta.hook}
                              </p>
                            ) : (
                              <p className="text-[10.5px] text-slate-400 italic mt-0.5">
                                Bấm để điền Hook 3–5s, Mạch kể chuyện, SFX...
                              </p>
                            )}
                          </button>
                          {t.productLink && (
                            <a
                              href={t.productLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10.5px] font-bold text-blue-600 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Link Video / Demo
                            </a>
                          )}
                        </td>

                        <td className="px-3 py-2.5">
                          <select
                            value={meta.settingFormat || t.postFormat || ""}
                            onChange={(e) => {
                              const nextFmt = e.target.value;
                              void patchTaskInline(t.id, {
                                postFormat: nextFmt,
                                tiktokMetaJson: {
                                  ...meta,
                                  settingFormat: nextFmt,
                                },
                              });
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                          >
                            {tiktokOptions.formats.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            data-testid={`open-episode-script-btn-${idx + 1}`}
                            onClick={() => onOpenScriptsMultiSheet([t.id])}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                              filledRows > 0
                                ? "border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900"
                                : "border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700"
                            }`}
                          >
                            <Film className="w-3 h-3" />
                            {filledRows > 0
                              ? `${filledRows} cảnh`
                              : "Viết KB"}
                          </button>
                        </td>

                        <td className="px-3 py-2.5">
                          <select
                            value={t.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as TaskStatus;
                              if (nextStatus === t.status) return;
                              if (nextStatus === "WAITING_APPROVAL") {
                                void patchTaskInline(
                                  t.id,
                                  {
                                    action: "SUBMIT_FOR_REVIEW",
                                    notifyUrl: `/projects/${project.slug}?channel=TIKTOK&taskId=${t.id}`,
                                  },
                                  "Đã gửi Leader duyệt tập TikTok!"
                                );
                                return;
                              }
                              if (
                                nextStatus === "APPROVED_FINAL" &&
                                currentUserRole === "LEADER"
                              ) {
                                void patchTaskInline(
                                  t.id,
                                  { action: "APPROVE" },
                                  "Đã duyệt Final tập TikTok!"
                                );
                                return;
                              }
                              if (nextStatus === "PUBLISHED") {
                                void patchTaskInline(
                                  t.id,
                                  { action: "MARK_PUBLISHED", isAired: true },
                                  "Đã đánh dấu Đã Air!"
                                );
                                return;
                              }
                              if (nextStatus === "DONE") {
                                void patchTaskInline(
                                  t.id,
                                  { action: "MARK_DONE" },
                                  "Đã hoàn tất tập TikTok!"
                                );
                                return;
                              }
                              void patchTaskInline(t.id, {
                                status: nextStatus,
                                isAired: false,
                              });
                            }}
                            className={`w-full rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                              getContentStatusDisplay(t.status, t.isAired)
                                .badgeClass
                            }`}
                          >
                            {getAllowedContentStatusesForRole(
                              currentUserRole,
                              t.status
                            ).map((opt) => (
                              <option
                                key={opt.value}
                                value={opt.value}
                                disabled={opt.disabled}
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-3 py-2.5">
                          <MultiAssigneePicker
                            users={users}
                            value={getTaskAssigneeIds(t)}
                            onChange={(nextIds) =>
                              void patchTaskInline(t.id, {
                                assigneeIds: nextIds,
                                assigneeId: nextIds[0] || null,
                              })
                            }
                            usePortal
                            compact
                          />
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              data-testid={`order-tiktok-video-btn-${idx + 1}`}
                              onClick={() =>
                                onRequestVideoOrder(
                                  t,
                                  getOrInitEpisodeVideoBriefItem(t, series)
                                )
                              }
                              title="Tạo Order Quay / Dựng đổ sẵn kịch bản tập này"
                              className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Camera className="w-3 h-3" />
                              Order Quay
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Popup Khung ý & Kịch bản 9 cột cho 1 tập */}
      <TikTokEpisodeModal
        open={episodeModalOpen}
        project={project}
        seriesList={seriesList}
        allTikTokTasks={activeTasks}
        users={users}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        task={editingTask}
        prefill={activePrefill}
        initialTab={modalInitialTab}
        onClose={() => {
          setEpisodeModalOpen(false);
          setEditingTask(null);
          setActivePrefill(null);
          onConsumeCreatePrefill?.();
        }}
        onSaved={(savedTask, isNew) => {
          if (isNew) {
            onTasksAdded([savedTask]);
          } else {
            onTaskUpdated(savedTask);
          }
        }}
        onOpenInMultiSheet={(tid) => onOpenScriptsMultiSheet([tid])}
        onOrderVideoShoot={(t, brief) => {
          setEpisodeModalOpen(false);
          onRequestVideoOrder(t, brief);
        }}
      />

      {/* Kho lưu trữ bài ẩn */}
      <ContentArchiveModal
        open={archiveModalOpen}
        project={project}
        syncTick={archiveSyncTick}
        activeChannel="TIKTOK"
        onClose={() => setArchiveModalOpen(false)}
        onRestored={(restored) => onTasksRestoredFromArchive(restored)}
        onCountSync={(count) => onArchivedCountSync(count)}
        onOpenEditor={(target) => {
          setArchiveModalOpen(false);
          setEditingTask(target);
          setActivePrefill(null);
          setModalInitialTab("BRIEF");
          setEpisodeModalOpen(true);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteConfirmIds && deleteConfirmIds.length > 0)}
        itemName={
          deleteConfirmIds
            ? `${deleteConfirmIds.length} tập TikTok đã chọn`
            : ""
        }
        loading={deleting}
        onConfirm={() => {
          if (deleteConfirmIds) void executeDelete(deleteConfirmIds);
        }}
        onCancel={() => setDeleteConfirmIds(null)}
      />
    </div>
  );
}
