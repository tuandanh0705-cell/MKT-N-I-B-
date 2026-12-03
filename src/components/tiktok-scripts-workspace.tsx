"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  Check,
  Clapperboard,
  FileSpreadsheet,
  Film,
  Layers,
  Maximize2,
  Plus,
  Save,
  Scissors,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { VideoScriptBriefEditor } from "@/components/video-script-brief-editor";
import { useToast } from "@/components/toast-provider";
import {
  VIDEO_ORDER_KIND_META,
  countFilledScriptRows,
  createDefaultEditScript,
  createDefaultShootScript,
  normalizeMediaBriefItems,
  type MediaBriefItem,
  type VideoOrderKind,
} from "@/lib/media-brief";
import {
  buildShootScriptFromEpisodeMeta,
  getOrInitEpisodeVideoBriefItem,
  getSeriesBadgeClass,
  normalizeTikTokEpisodeMeta,
  normalizeTikTokSeriesList,
} from "@/lib/tiktok-plan";
import type { SimpleProject, TaskItem } from "@/types/crm";

interface TikTokScriptsWorkspaceProps {
  project: SimpleProject;
  tiktokTasks: TaskItem[];
  openSheetTaskIds: string[];
  onChangeOpenSheetTaskIds: (ids: string[]) => void;
  onTaskUpdated: (updated: TaskItem) => void;
  onCreateNewEpisode: () => void;
  onBatchOrderVideoShoot: (
    tasks: TaskItem[],
    briefItems: MediaBriefItem[]
  ) => void;
}

interface PickerPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

function computePickerPosition(el: HTMLElement): PickerPosition {
  const rect = el.getBoundingClientRect();
  const margin = 12;
  const width = Math.min(384, window.innerWidth - margin * 2);
  const preferredLeft =
    rect.left + width <= window.innerWidth - margin
      ? rect.left
      : rect.right - width;
  const left = Math.max(
    margin,
    Math.min(preferredLeft, window.innerWidth - width - margin)
  );
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const top =
    spaceBelow >= 240
      ? rect.bottom + 6
      : Math.max(margin, Math.min(rect.bottom + 6, window.innerHeight - 280 - margin));
  const maxHeight = Math.max(200, window.innerHeight - top - margin);
  return { top, left, width, maxHeight };
}

export function TikTokScriptsWorkspace({
  project,
  tiktokTasks,
  openSheetTaskIds,
  onChangeOpenSheetTaskIds,
  onTaskUpdated,
  onCreateNewEpisode,
  onBatchOrderVideoShoot,
}: TikTokScriptsWorkspaceProps) {
  const { showToast } = useToast();
  const activeTasks = useMemo(
    () => tiktokTasks.filter((t) => !t.archivedAt),
    [tiktokTasks]
  );
  const taskMap = useMemo(
    () => new Map(activeTasks.map((t) => [t.id, t])),
    [activeTasks]
  );
  const seriesList = useMemo(
    () => normalizeTikTokSeriesList(project.contentMatrixJson),
    [project.contentMatrixJson]
  );
  const seriesMap = useMemo(
    () => new Map(seriesList.map((s) => [s.id, s])),
    [seriesList]
  );

  // Lọc danh sách sheet hợp lệ đang mở; nếu rỗng nhưng có tập thì tự mở sẵn tối đa 3 tập gần nhất
  const validOpenIds = useMemo(() => {
    const filtered = openSheetTaskIds.filter((id) => taskMap.has(id));
    if (filtered.length > 0) return filtered;
    return activeTasks.slice(0, 3).map((t) => t.id);
  }, [openSheetTaskIds, taskMap, activeTasks]);

  const [activeSheetId, setActiveSheetId] = useState<string>(
    validOpenIds[0] || ""
  );
  const resolvedActiveId = validOpenIds.includes(activeSheetId)
    ? activeSheetId
    : validOpenIds[0] || "";

  // Lưu bản nháp cục bộ theo từng taskId để chuyển qua lại giữa nhiều sheet KHÔNG mất dữ liệu đang gõ
  const [draftsByTaskId, setDraftsByTaskId] = useState<
    Record<string, MediaBriefItem>
  >({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  // Popover chọn mở cùng lúc nhiều sheet (dùng chung cho cả chế độ thường & phóng to toàn màn hình)
  const [pickerAnchorEl, setPickerAnchorEl] = useState<HTMLElement | null>(null);
  const [pickerPos, setPickerPos] = useState<PickerPosition | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSeriesFilter, setPickerSeriesFilter] = useState("ALL");
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const fsPickerRef = useRef<HTMLDivElement | null>(null);
  const pickerPopoverRef = useRef<HTMLDivElement | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const pickerOpen = Boolean(pickerAnchorEl && pickerPos);

  function closePicker() {
    setPickerAnchorEl(null);
    setPickerPos(null);
  }

  function togglePickerFromElement(el: HTMLElement | null) {
    if (!el || typeof window === "undefined") {
      closePicker();
      return;
    }
    if (pickerAnchorEl === el) {
      closePicker();
      return;
    }
    setPickerAnchorEl(el);
    setPickerPos(computePickerPosition(el));
  }

  useEffect(() => {
    if (!pickerOpen && !fullscreenOpen) return;
    function handleOutside(e: MouseEvent) {
      if (!pickerOpen) return;
      const target = e.target as Node;
      const insidePopover = pickerPopoverRef.current?.contains(target) ?? false;
      const insideAnchor = pickerAnchorEl?.contains(target) ?? false;
      const insideNormal = pickerRef.current?.contains(target) ?? false;
      const insideFs = fsPickerRef.current?.contains(target) ?? false;
      if (!insidePopover && !insideAnchor && !insideNormal && !insideFs) {
        closePicker();
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (pickerOpen) {
          closePicker();
        } else if (fullscreenOpen) {
          setFullscreenOpen(false);
        }
      }
    }
    function handleReposition() {
      if (!pickerOpen || !pickerAnchorEl) return;
      if (!document.body.contains(pickerAnchorEl)) {
        closePicker();
        return;
      }
      setPickerPos(computePickerPosition(pickerAnchorEl));
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [pickerOpen, pickerAnchorEl, fullscreenOpen]);

  useEffect(() => {
    if (!fullscreenOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreenOpen]);

  function getBriefItemForTask(task: TaskItem): MediaBriefItem {
    if (draftsByTaskId[task.id]) return draftsByTaskId[task.id];
    const meta = normalizeTikTokEpisodeMeta(task.tiktokMetaJson);
    const series = meta.seriesId ? seriesMap.get(meta.seriesId) : null;
    return getOrInitEpisodeVideoBriefItem(task, series);
  }

  function updateTaskDraft(taskId: string, nextItem: MediaBriefItem) {
    setDraftsByTaskId((prev) => ({ ...prev, [taskId]: nextItem }));
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(taskId);
      return next;
    });
  }

  function toggleSheetInPicker(taskId: string) {
    const exists = validOpenIds.includes(taskId);
    if (exists) {
      const next = validOpenIds.filter((id) => id !== taskId);
      onChangeOpenSheetTaskIds(next);
      if (resolvedActiveId === taskId) {
        setActiveSheetId(next[0] || "");
      }
    } else {
      const next = [...validOpenIds, taskId];
      onChangeOpenSheetTaskIds(next);
      setActiveSheetId(taskId);
    }
  }

  function openEntireSeries(seriesId: string) {
    const matchedIds = activeTasks
      .filter(
        (t) => normalizeTikTokEpisodeMeta(t.tiktokMetaJson).seriesId === seriesId
      )
      .map((t) => t.id);
    if (matchedIds.length === 0) {
      showToast("Series này chưa có tập nào trong Kế hoạch nội dung.", "info");
      return;
    }
    const merged = Array.from(new Set([...validOpenIds, ...matchedIds]));
    onChangeOpenSheetTaskIds(merged);
    setActiveSheetId(matchedIds[0]);
    closePicker();
    showToast(`Đã mở ${matchedIds.length} sheet của Series!`);
  }

  async function saveSingleSheet(taskId: string, silent = false) {
    const task = taskMap.get(taskId);
    if (!task) return false;
    const briefItem = getBriefItemForTask(task);
    setSavingTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaBriefItemsJson: [briefItem],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!silent) {
          showToast(data.error || "Không lưu được kịch bản.", "error");
        }
        return false;
      }
      onTaskUpdated(data.task);
      setDirtyIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
      if (!silent) showToast(`Đã lưu kịch bản "${task.title}"!`);
      return true;
    } finally {
      setSavingTaskId(null);
    }
  }

  async function saveAllDirtySheets() {
    const ids = Array.from(dirtyIds).filter((id) => taskMap.has(id));
    if (ids.length === 0) return;
    setSavingAll(true);
    try {
      let okCount = 0;
      for (const id of ids) {
        const ok = await saveSingleSheet(id, true);
        if (ok) okCount += 1;
      }
      showToast(`Đã lưu đồng loạt ${okCount}/${ids.length} sheet kịch bản!`);
    } finally {
      setSavingAll(false);
    }
  }

  const pickerFilteredTasks = useMemo(() => {
    return activeTasks.filter((t) => {
      const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
      if (pickerSeriesFilter !== "ALL" && meta.seriesId !== pickerSeriesFilter) {
        return false;
      }
      if (pickerSearch.trim()) {
        const q = pickerSearch.toLowerCase();
        const hit =
          t.title.toLowerCase().includes(q) ||
          (meta.seriesName || "").toLowerCase().includes(q) ||
          meta.hook.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [activeTasks, pickerSeriesFilter, pickerSearch]);

  const activeTask = resolvedActiveId ? taskMap.get(resolvedActiveId) : null;
  const activeMeta = activeTask
    ? normalizeTikTokEpisodeMeta(activeTask.tiktokMetaJson)
    : null;
  const activeSeries = activeMeta?.seriesId
    ? seriesMap.get(activeMeta.seriesId) || null
    : null;
  const activeBriefItem = activeTask ? getBriefItemForTask(activeTask) : null;
  const activeVideoKind: VideoOrderKind =
    activeBriefItem?.videoKind === "EDIT_ONLY" ? "EDIT_ONLY" : "SHOOT_AND_EDIT";

  const openTasksList = validOpenIds
    .map((id) => taskMap.get(id))
    .filter((t): t is TaskItem => Boolean(t));

  function renderSheetTabsStrip(inFullscreen: boolean) {
    if (openTasksList.length === 0) return null;
    return (
      <div
        data-testid={
          inFullscreen
            ? "tt-fs-sheet-tabs-strip"
            : "tiktok-sheet-tabs-strip"
        }
        className={`flex items-center gap-1.5 overflow-x-auto ${
          inFullscreen ? "py-1" : "pb-1 pt-2 border-t border-slate-100"
        }`}
      >
        {openTasksList.map((t, idx) => {
          const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
          const isActive = t.id === resolvedActiveId;
          const isDirty = dirtyIds.has(t.id);
          return (
            <div
              key={t.id}
              data-testid={
                inFullscreen
                  ? `tt-fs-sheet-tab-${idx + 1}`
                  : `tiktok-sheet-tab-${idx + 1}`
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shrink-0 max-w-[240px] transition ${
                isActive
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                  : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveSheetId(t.id)}
                className="inline-flex items-center gap-1.5 min-w-0 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 shrink-0 opacity-85" />
                <span className="truncate">
                  {meta.episodeNumber ? `Tập ${meta.episodeNumber}: ` : ""}
                  {t.title}
                </span>
                {isDirty && (
                  <span
                    title="Có thay đổi chưa lưu"
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isActive ? "bg-amber-300" : "bg-amber-500"
                    }`}
                  />
                )}
              </button>
              {openTasksList.length > 1 && (
                <button
                  type="button"
                  onClick={() => toggleSheetInPicker(t.id)}
                  title="Đóng sheet này"
                  className={`p-0.5 rounded hover:bg-black/15 cursor-pointer shrink-0 ${
                    isActive ? "text-white/80" : "text-slate-400"
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {inFullscreen && (
          <button
            type="button"
            data-testid="tt-fs-add-sheet-btn"
            onClick={(e) => togglePickerFromElement(e.currentTarget)}
            className="inline-flex items-center gap-1 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 px-2.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm sheet
          </button>
        )}
      </div>
    );
  }

  return (
    <div data-testid="tiktok-scripts-workspace" className="space-y-4">
      {/* Thanh Multi-sheet (chọn cùng lúc nhiều sheet được) */}
      <div className="bg-white rounded-2xl border-2 border-emerald-200/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Kịch bản chi tiết TikTok — Multi-sheet ({openTasksList.length} sheet đang mở)
            </h2>
            <p className="text-xs text-slate-500">
              Chọn mở song song nhiều tập dạng thanh sheet để viết &amp; rà soát kịch bản 9 cột cho cả buổi quay, rồi Order Quay gộp 1 chạm.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Popover chọn nhiều sheet cùng lúc */}
            <div ref={pickerRef} className="relative">
              <button
                type="button"
                data-testid="tiktok-multi-sheet-picker-btn"
                onClick={(e) => togglePickerFromElement(e.currentTarget)}
                className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                Chọn nhiều sheet ({openTasksList.length}/{activeTasks.length})
              </button>
            </div>

            {openTasksList.length > 0 && (
              <button
                type="button"
                data-testid="tt-open-fullscreen-multisheet-btn"
                onClick={() => {
                  closePicker();
                  setFullscreenOpen(true);
                }}
                className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 text-emerald-600" />
                Phóng to Multi-sheet
              </button>
            )}

            {dirtyIds.size > 1 && (
              <button
                type="button"
                disabled={savingAll}
                onClick={() => void saveAllDirtySheets()}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingAll ? "Đang lưu..." : `Lưu tất cả (${dirtyIds.size})`}
              </button>
            )}

            {openTasksList.length > 0 && (
              <button
                type="button"
                data-testid="tt-batch-order-shoot-btn"
                onClick={() => {
                  const items = openTasksList.map((t) => getBriefItemForTask(t));
                  onBatchOrderVideoShoot(openTasksList, items);
                }}
                className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Order Quay gộp ({openTasksList.length} sheet)
              </button>
            )}

            <button
              type="button"
              onClick={onCreateNewEpisode}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tập mới
            </button>
          </div>
        </div>

        {/* Dải Tab Sheet ngang chuyển qua lại giữa các tập */}
        {renderSheetTabsStrip(false)}
      </div>

      {/* Khu vực soạn thảo của Sheet đang chọn */}
      {!activeTask || !activeBriefItem ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">
            Chưa có tập TikTok nào để mở kịch bản
          </p>
          <p className="text-xs text-slate-500">
            Hãy tạo tập mới trong <strong>Kế hoạch nội dung</strong> hoặc bấm <strong>+ Tập mới</strong> phía trên.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
          {/* Thanh thông tin ngữ cảnh Tập & Series */}
          <div className="rounded-xl border border-violet-200/80 bg-violet-50/50 p-3 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {activeMeta?.episodeNumber && (
                  <span className="rounded-md bg-slate-900 text-amber-300 px-2 py-0.5 text-[11px] font-black">
                    Tập {activeMeta.episodeNumber}
                  </span>
                )}
                <span className="font-extrabold text-slate-900 text-sm">
                  {activeTask.title}
                </span>
                {(activeSeries?.name || activeMeta?.seriesName) && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${getSeriesBadgeClass(
                      activeSeries?.name || activeMeta?.seriesName || ""
                    )}`}
                  >
                    {activeSeries?.name || activeMeta?.seriesName}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="tt-script-sync-btn"
                  onClick={() => {
                    const meta = normalizeTikTokEpisodeMeta(
                      activeTask.tiktokMetaJson
                    );
                    const generated = buildShootScriptFromEpisodeMeta(
                      activeTask.title,
                      meta,
                      activeSeries
                    );
                    updateTaskDraft(activeTask.id, {
                      ...activeBriefItem,
                      videoKind: "SHOOT_AND_EDIT",
                      shootScript: generated,
                    });
                    showToast("Đã đổ Khung ý tập sang bảng 9 cột!");
                  }}
                  className="rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-emerald-600" />
                  Đổ từ Khung ý
                </button>

                <button
                  type="button"
                  data-testid="tt-script-save-btn"
                  disabled={savingTaskId === activeTask.id}
                  onClick={() => void saveSingleSheet(activeTask.id)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                    dirtyIds.has(activeTask.id)
                      ? "bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
                      : "bg-slate-900 hover:bg-slate-800 text-amber-300"
                  }`}
                >
                  <Save className="w-3 h-3" />
                  {savingTaskId === activeTask.id
                    ? "Đang lưu..."
                    : dirtyIds.has(activeTask.id)
                      ? "Lưu thay đổi *"
                      : "Lưu kịch bản"}
                </button>
              </div>
            </div>

            {(activeMeta?.hook ||
              activeSeries?.persona ||
              activeMeta?.verificationNote) && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 text-[11px] text-slate-700">
                {activeMeta?.hook && (
                  <div>
                    <strong className="text-rose-800">🎣 Hook 3–5s:</strong>{" "}
                    {activeMeta.hook}
                  </div>
                )}
                {activeSeries?.persona && (
                  <div>
                    <strong className="text-violet-900">👤 Nhân vật:</strong>{" "}
                    {activeSeries.persona}
                  </div>
                )}
                {activeMeta?.verificationNote && (
                  <div>
                    <strong className="text-emerald-900">✅ Kiểm chứng:</strong>{" "}
                    {activeMeta.verificationNote}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Chọn Loại 1 Quay & Dựng / Loại 2 Dựng Video */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1">
              <button
                type="button"
                onClick={() =>
                  updateTaskDraft(activeTask.id, {
                    ...activeBriefItem,
                    videoKind: "SHOOT_AND_EDIT",
                    shootScript:
                      activeBriefItem.shootScript ?? createDefaultShootScript(),
                  })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  activeVideoKind === "SHOOT_AND_EDIT"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:bg-white"
                }`}
              >
                <Clapperboard className="w-3.5 h-3.5" />
                {VIDEO_ORDER_KIND_META.SHOOT_AND_EDIT.label}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateTaskDraft(activeTask.id, {
                    ...activeBriefItem,
                    videoKind: "EDIT_ONLY",
                    editScript:
                      activeBriefItem.editScript ?? createDefaultEditScript(),
                  })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  activeVideoKind === "EDIT_ONLY"
                    ? "bg-violet-600 text-white"
                    : "text-slate-600 hover:bg-white"
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                {VIDEO_ORDER_KIND_META.EDIT_ONLY.label}
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onBatchOrderVideoShoot([activeTask], [activeBriefItem])
              }
              className="rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Order Quay riêng tập này
            </button>
          </div>

          <VideoScriptBriefEditor
            videoIndex={0}
            videoKind={activeVideoKind}
            shootScript={activeBriefItem.shootScript}
            editScript={activeBriefItem.editScript}
            onChangeShootScript={(nextShoot) =>
              updateTaskDraft(activeTask.id, {
                ...activeBriefItem,
                videoKind: "SHOOT_AND_EDIT",
                shootScript: nextShoot,
              })
            }
            onChangeEditScript={(nextEdit) =>
              updateTaskDraft(activeTask.id, {
                ...activeBriefItem,
                videoKind: "EDIT_ONLY",
                editScript: nextEdit,
              })
            }
            showKindSwitcher={false}
            onRequestFullscreen={() => {
              closePicker();
              setFullscreenOpen(true);
            }}
          />
        </div>
      )}

      {/* Modal Phóng to toàn màn hình hỗ trợ đầy đủ Multi-sheet TikTok */}
      {fullscreenOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            data-testid="tt-multisheet-fullscreen-modal"
            className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-3"
          >
            <div
              className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
              onClick={() => {
                closePicker();
                setFullscreenOpen(false);
              }}
            />
            <div className="relative z-10 w-[98vw] max-w-[1640px] h-[94vh] bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden">
              {/* Top Bar Toàn màn hình: Tiêu đề Multi-sheet + Chọn nhiều sheet + Loại 1/2 + Đổ khung ý + Lưu + Order + Thu gọn */}
              <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200 bg-slate-50 space-y-2 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                      Kịch bản chi tiết TikTok — Multi-sheet ({openTasksList.length} sheet)
                    </span>
                    {activeSeries?.name || activeMeta?.seriesName ? (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${getSeriesBadgeClass(
                          activeSeries?.name || activeMeta?.seriesName || ""
                        )}`}
                      >
                        {activeSeries?.name || activeMeta?.seriesName}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Nút Chọn nhiều sheet ngay trong Toàn màn hình */}
                    <div ref={fsPickerRef} className="relative">
                      <button
                        type="button"
                        data-testid="tt-fs-multi-sheet-picker-btn"
                        onClick={(e) => togglePickerFromElement(e.currentTarget)}
                        className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Chọn nhiều sheet ({openTasksList.length}/{activeTasks.length})
                      </button>
                    </div>

                    {activeTask && activeBriefItem && (
                      <>
                        {/* Chuyển Loại 1 / Loại 2 nhanh */}
                        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateTaskDraft(activeTask.id, {
                                ...activeBriefItem,
                                videoKind: "SHOOT_AND_EDIT",
                                shootScript:
                                  activeBriefItem.shootScript ??
                                  createDefaultShootScript(),
                              })
                            }
                            className={`rounded-lg px-2 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                              activeVideoKind === "SHOOT_AND_EDIT"
                                ? "bg-emerald-600 text-white"
                                : "text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            <Clapperboard className="w-3 h-3" />
                            Quay &amp; Dựng
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTaskDraft(activeTask.id, {
                                ...activeBriefItem,
                                videoKind: "EDIT_ONLY",
                                editScript:
                                  activeBriefItem.editScript ??
                                  createDefaultEditScript(),
                              })
                            }
                            className={`rounded-lg px-2 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                              activeVideoKind === "EDIT_ONLY"
                                ? "bg-violet-600 text-white"
                                : "text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            <Scissors className="w-3 h-3" />
                            Dựng Video
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const meta = normalizeTikTokEpisodeMeta(
                              activeTask.tiktokMetaJson
                            );
                            const generated = buildShootScriptFromEpisodeMeta(
                              activeTask.title,
                              meta,
                              activeSeries
                            );
                            updateTaskDraft(activeTask.id, {
                              ...activeBriefItem,
                              videoKind: "SHOOT_AND_EDIT",
                              shootScript: generated,
                            });
                            showToast("Đã đổ Khung ý tập sang bảng 9 cột!");
                          }}
                          className="rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                          Đổ từ Khung ý
                        </button>

                        <button
                          type="button"
                          data-testid="tt-fs-save-btn"
                          disabled={savingTaskId === activeTask.id}
                          onClick={() => void saveSingleSheet(activeTask.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                            dirtyIds.has(activeTask.id)
                              ? "bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
                              : "bg-slate-200 hover:bg-slate-300 text-slate-800"
                          }`}
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingTaskId === activeTask.id
                            ? "Đang lưu..."
                            : dirtyIds.has(activeTask.id)
                              ? "Lưu sheet này *"
                              : "Lưu"}
                        </button>
                      </>
                    )}

                    {dirtyIds.size > 1 && (
                      <button
                        type="button"
                        disabled={savingAll}
                        onClick={() => void saveAllDirtySheets()}
                        className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingAll
                          ? "Đang lưu..."
                          : `Lưu tất cả (${dirtyIds.size})`}
                      </button>
                    )}

                    {openTasksList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const items = openTasksList.map((t) =>
                            getBriefItemForTask(t)
                          );
                          closePicker();
                          setFullscreenOpen(false);
                          onBatchOrderVideoShoot(openTasksList, items);
                        }}
                        className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Order Quay ({openTasksList.length})
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="tt-fs-close-btn"
                      onClick={() => {
                        closePicker();
                        setFullscreenOpen(false);
                      }}
                      className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Xong &amp; Thu gọn
                    </button>
                  </div>
                </div>

                {/* Thanh chuyển Tab Multi-sheet ngay trong chế độ phóng to */}
                {renderSheetTabsStrip(true)}
              </div>

              {/* Nội dung soạn thảo toàn màn hình */}
              <div className="flex-1 overflow-auto p-3 sm:p-4 bg-slate-50 space-y-2.5">
                {!activeTask || !activeBriefItem ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                    Chưa có sheet nào được chọn. Bấm{" "}
                    <strong>Chọn nhiều sheet</strong> ở góc trên để mở tập cần viết kịch bản.
                  </div>
                ) : (
                  <>
                    {(activeMeta?.hook ||
                      activeSeries?.persona ||
                      activeMeta?.verificationNote) && (
                      <div className="rounded-xl border border-violet-200/80 bg-violet-50/70 px-3 py-2 grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-slate-700">
                        {activeMeta?.hook && (
                          <div className="truncate" title={activeMeta.hook}>
                            <strong className="text-rose-800">🎣 Hook 3–5s:</strong>{" "}
                            {activeMeta.hook}
                          </div>
                        )}
                        {activeSeries?.persona && (
                          <div className="truncate" title={activeSeries.persona}>
                            <strong className="text-violet-900">👤 Nhân vật:</strong>{" "}
                            {activeSeries.persona}
                          </div>
                        )}
                        {activeMeta?.verificationNote && (
                          <div
                            className="truncate"
                            title={activeMeta.verificationNote}
                          >
                            <strong className="text-emerald-900">
                              ✅ Kiểm chứng:
                            </strong>{" "}
                            {activeMeta.verificationNote}
                          </div>
                        )}
                      </div>
                    )}

                    <VideoScriptBriefEditor
                      videoIndex={0}
                      videoKind={activeVideoKind}
                      shootScript={activeBriefItem.shootScript}
                      editScript={activeBriefItem.editScript}
                      onChangeShootScript={(nextShoot) =>
                        updateTaskDraft(activeTask.id, {
                          ...activeBriefItem,
                          videoKind: "SHOOT_AND_EDIT",
                          shootScript: nextShoot,
                        })
                      }
                      onChangeEditScript={(nextEdit) =>
                        updateTaskDraft(activeTask.id, {
                          ...activeBriefItem,
                          videoKind: "EDIT_ONLY",
                          editScript: nextEdit,
                        })
                      }
                      showKindSwitcher={false}
                      isFullscreenView
                    />
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Popover chọn nhiều sheet (Portal fixed, tự động bám nút bấm & chống tràn viền màn hình) */}
      {pickerOpen &&
        pickerPos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={pickerPopoverRef}
            data-testid={
              fullscreenOpen
                ? "tt-fs-multi-sheet-picker"
                : "tiktok-multi-sheet-picker"
            }
            style={{
              top: pickerPos.top,
              left: pickerPos.left,
              width: pickerPos.width,
              maxHeight: pickerPos.maxHeight,
            }}
            className="fixed z-[130] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl p-3 space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-slate-900">
                Chọn nhiều tập mở song song
              </span>
              <button
                type="button"
                onClick={closePicker}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="relative">
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Tìm tập..."
                  className="w-full rounded-lg border border-slate-200 pl-6 pr-2 py-1 text-[11px]"
                />
              </div>
              <select
                value={pickerSeriesFilter}
                onChange={(e) => setPickerSeriesFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
              >
                <option value="ALL">Tất cả Series</option>
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {seriesList.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10.5px] font-bold text-slate-400">
                  Mở nhanh cả Series:
                </span>
                {seriesList.slice(0, 4).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openEntireSeries(s.id)}
                    className="rounded-md bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-900 px-1.5 py-0.5 text-[10px] font-bold cursor-pointer"
                  >
                    + {s.name}
                  </button>
                ))}
              </div>
            )}

            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl">
              {pickerFilteredTasks.length === 0 ? (
                <div className="p-4 text-center text-slate-400">
                  Không có tập nào phù hợp.
                </div>
              ) : (
                pickerFilteredTasks.map((t) => {
                  const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
                  const checked = validOpenIds.includes(t.id);
                  const filled = normalizeMediaBriefItems(
                    t.mediaBriefItemsJson
                  )[0];
                  const sceneCount = filled ? countFilledScriptRows(filled) : 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={
                        fullscreenOpen
                          ? `fs-picker-sheet-toggle-${t.id}`
                          : `picker-sheet-toggle-${t.id}`
                      }
                      onClick={() => toggleSheetInPicker(t.id)}
                      className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                        checked ? "bg-emerald-50/80" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? "bg-emerald-600 border-emerald-600 text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {meta.episodeNumber
                              ? `Tập ${meta.episodeNumber}: `
                              : ""}
                            {t.title}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {meta.seriesName || "Tập lẻ"} •{" "}
                            {sceneCount > 0
                              ? `${sceneCount} cảnh`
                              : "Chưa viết kịch bản"}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  const allIds = pickerFilteredTasks
                    .slice(0, 12)
                    .map((t) => t.id);
                  onChangeOpenSheetTaskIds(allIds);
                  if (allIds[0]) setActiveSheetId(allIds[0]);
                }}
                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                Mở tất cả ({Math.min(pickerFilteredTasks.length, 12)})
              </button>
              <button
                type="button"
                onClick={closePicker}
                className="rounded-lg bg-slate-900 text-white px-3 py-1 text-[11px] font-bold cursor-pointer"
              >
                Xong
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
