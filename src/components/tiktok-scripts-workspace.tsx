"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Camera,
  Check,
  Clapperboard,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Film,
  Layers,
  Link2,
  Maximize2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Search,
  Sparkles,
  Trash2,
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
  normalizeChannelStrategy,
  normalizeTikTokEpisodeMeta,
  normalizeTikTokSeriesList,
} from "@/lib/tiktok-plan";
import {
  getEmbedUrlsForTikTokSheet,
  normalizeTikTokGoogleSheets,
  type TikTokGoogleSheetItem,
} from "@/lib/tiktok-google-sheets";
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
  onProjectOverviewUpdated?: (nextOverviewJson: unknown) => void;
  onOrderFromGoogleSheet?: (sheet: TikTokGoogleSheetItem) => void;
}

interface PickerPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

type WorkspaceMode = "GOOGLE_SHEET" | "INTERNAL_9COL";
type SheetFrameStyle = "FULL" | "MINIMAL";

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
      : Math.max(
          margin,
          Math.min(rect.bottom + 6, window.innerHeight - 280 - margin)
        );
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
  onProjectOverviewUpdated,
  onOrderFromGoogleSheet,
}: TikTokScriptsWorkspaceProps) {
  const { showToast } = useToast();

  // ==========================
  // 1. GOOGLE SHEETS MULTI-SHEET (MẶC ĐỊNH — ĐỒNG BỘ 2 CHIỀU REALTIME)
  // ==========================
  const [workspaceMode, setWorkspaceMode] =
    useState<WorkspaceMode>("GOOGLE_SHEET");

  const initialSheets = useMemo(
    () => normalizeTikTokGoogleSheets(project.overviewJson),
    [project.overviewJson]
  );
  const [localSheetsState, setLocalSheetsState] = useState<{
    projectId: string;
    items: TikTokGoogleSheetItem[];
  } | null>(null);
  const googleSheets =
    localSheetsState && localSheetsState.projectId === project.id
      ? localSheetsState.items
      : initialSheets;

  function setGoogleSheets(items: TikTokGoogleSheetItem[]) {
    setLocalSheetsState({ projectId: project.id, items });
  }

  const fallbackPlanSheetUrl = useMemo(() => {
    const strategy = normalizeChannelStrategy(project.overviewJson, "TIKTOK");
    return strategy.planSheetUrl.trim();
  }, [project.overviewJson]);

  const [activeGoogleSheetId, setActiveGoogleSheetId] = useState<string>(
    initialSheets[0]?.id || ""
  );
  const resolvedActiveGoogleSheet = useMemo(() => {
    if (googleSheets.length === 0) return null;
    return (
      googleSheets.find((s) => s.id === activeGoogleSheetId) ?? googleSheets[0]
    );
  }, [googleSheets, activeGoogleSheetId]);

  const [sheetUrlInput, setSheetUrlInput] = useState("");
  const [sheetTitleInput, setSheetTitleInput] = useState("");
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [submittingSheet, setSubmittingSheet] = useState(false);
  const [deletingSheetId, setDeletingSheetId] = useState<string | null>(null);
  const [frameStyle, setFrameStyle] = useState<SheetFrameStyle>("FULL");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [iframeLoadedKey, setIframeLoadedKey] = useState<string | null>(null);
  const [copiedSheetId, setCopiedSheetId] = useState<string | null>(null);
  const [gsFullscreenOpen, setGsFullscreenOpen] = useState(false);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const activeEmbedInfo = useMemo(() => {
    if (!resolvedActiveGoogleSheet) return null;
    return getEmbedUrlsForTikTokSheet(resolvedActiveGoogleSheet);
  }, [resolvedActiveGoogleSheet]);

  const activeIframeSrc = useMemo(() => {
    if (!activeEmbedInfo) return "";
    return frameStyle === "MINIMAL"
      ? activeEmbedInfo.embedMinimalUrl
      : activeEmbedInfo.embedFullUrl;
  }, [activeEmbedInfo, frameStyle]);

  const activeIframeKey = resolvedActiveGoogleSheet
    ? `${resolvedActiveGoogleSheet.id}-${frameStyle}-${reloadNonce}`
    : "";

  const isIframeLoading = Boolean(
    activeIframeKey && iframeLoadedKey !== activeIframeKey
  );

  // Tự ẩn lớp shimmer tải sau tối đa 3.5 giây phòng trường hợp trình duyệt không bắn onLoad kịp
  useEffect(() => {
    if (!activeIframeKey) return;
    const timer = window.setTimeout(() => {
      setIframeLoadedKey((prev) => (prev === activeIframeKey ? prev : activeIframeKey));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [activeIframeKey]);

  useEffect(() => {
    if (!gsFullscreenOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setGsFullscreenOpen(false);
    }
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleEsc);
    };
  }, [gsFullscreenOpen]);

  const hasPlanSheetAlreadyLinked = useMemo(() => {
    if (!fallbackPlanSheetUrl) return true;
    const normalizedFallback = fallbackPlanSheetUrl.toLowerCase();
    return googleSheets.some((s) => {
      if (s.url.toLowerCase() === normalizedFallback) return true;
      if (s.spreadsheetId && normalizedFallback.includes(s.spreadsheetId.toLowerCase())) {
        return true;
      }
      return false;
    });
  }, [fallbackPlanSheetUrl, googleSheets]);

  function startEditGoogleSheet(sheet: TikTokGoogleSheetItem) {
    setEditingSheetId(sheet.id);
    setSheetUrlInput(sheet.url);
    setSheetTitleInput(sheet.title);
    window.setTimeout(() => {
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    }, 30);
  }

  function cancelEditGoogleSheet() {
    setEditingSheetId(null);
    setSheetUrlInput("");
    setSheetTitleInput("");
  }

  async function handleSubmitGoogleSheet(
    e?: React.FormEvent,
    override?: { url: string; title?: string }
  ) {
    e?.preventDefault();
    const targetUrl = (override ? override.url : sheetUrlInput).trim();
    const targetTitle = (override ? override.title ?? "" : sheetTitleInput).trim();
    if (!targetUrl) {
      showToast("Hãy dán đường link Google Sheet vào ô bên trên.", "error");
      urlInputRef.current?.focus();
      return;
    }

    setSubmittingSheet(true);
    try {
      const isEditing = Boolean(editingSheetId && !override);
      const res = await fetch(`/api/projects/${project.id}/tiktok-sheets`, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEditing
            ? {
                sheetId: editingSheetId,
                url: targetUrl,
                title: targetTitle,
              }
            : {
                url: targetUrl,
                title: targetTitle,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không gắn được link Google Sheet.", "error");
        return;
      }

      const nextList: TikTokGoogleSheetItem[] = Array.isArray(data.sheets)
        ? data.sheets
        : [];
      setGoogleSheets(nextList);
      if (data.sheet?.id) {
        setActiveGoogleSheetId(data.sheet.id);
      }
      if (data.overviewJson !== undefined) {
        onProjectOverviewUpdated?.(data.overviewJson);
      }

      setEditingSheetId(null);
      setSheetUrlInput("");
      setSheetTitleInput("");
      setReloadNonce((n) => n + 1);

      if (isEditing) {
        showToast(`Đã cập nhật sheet "${data.sheet?.title || "Google Sheet"}"!`);
      } else if (data.existed) {
        showToast(`Link sheet này đã có sẵn — đã mở "${data.sheet?.title}"!`);
      } else {
        showToast(
          `Đã gắn "${data.sheet?.title || "Google Sheet"}" — đồng bộ 2 chiều trực tiếp!`
        );
      }
    } catch {
      showToast("Lỗi kết nối khi lưu link Google Sheet.", "error");
    } finally {
      setSubmittingSheet(false);
    }
  }

  async function handlePasteSheetUrls(
    e: React.ClipboardEvent<HTMLInputElement>
  ) {
    if (editingSheetId || submittingSheet) return;
    const rawText = e.clipboardData.getData("text") || "";
    const lines = rawText
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter((l) => /^https?:\/\//i.test(l) || /^docs\.google\.com\//i.test(l));

    if (lines.length < 2) return;

    e.preventDefault();
    setSubmittingSheet(true);
    try {
      let addedCount = 0;
      let latestList: TikTokGoogleSheetItem[] | null = null;
      let latestSheetId = "";
      let latestOverview: unknown = undefined;

      for (const link of lines) {
        const res = await fetch(`/api/projects/${project.id}/tiktok-sheets`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: link }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          addedCount += 1;
          if (Array.isArray(data.sheets)) latestList = data.sheets;
          if (data.sheet?.id) latestSheetId = data.sheet.id;
          if (data.overviewJson !== undefined) latestOverview = data.overviewJson;
        }
      }

      if (latestList) setGoogleSheets(latestList);
      if (latestSheetId) setActiveGoogleSheetId(latestSheetId);
      if (latestOverview !== undefined) {
        onProjectOverviewUpdated?.(latestOverview);
      }
      setSheetUrlInput("");
      setSheetTitleInput("");
      setReloadNonce((n) => n + 1);

      if (addedCount > 0) {
        showToast(`Đã gắn thêm ${addedCount} file Google Sheet!`);
      } else {
        showToast("Không gắn được link nào từ nội dung vừa dán.", "error");
      }
    } catch {
      showToast("Lỗi kết nối khi gắn nhiều link Google Sheet.", "error");
    } finally {
      setSubmittingSheet(false);
    }
  }

  async function handleDeleteGoogleSheet(sheet: TikTokGoogleSheetItem) {
    if (deletingSheetId) return;
    setDeletingSheetId(sheet.id);
    try {
      const res = await fetch(
        `/api/projects/${project.id}/tiktok-sheets?sheetId=${encodeURIComponent(
          sheet.id
        )}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không gỡ được link sheet.", "error");
        return;
      }
      const nextList: TikTokGoogleSheetItem[] = Array.isArray(data.sheets)
        ? data.sheets
        : [];
      setGoogleSheets(nextList);
      if (resolvedActiveGoogleSheet?.id === sheet.id) {
        setActiveGoogleSheetId(nextList[0]?.id || "");
      }
      if (editingSheetId === sheet.id) {
        cancelEditGoogleSheet();
      }
      if (data.overviewJson !== undefined) {
        onProjectOverviewUpdated?.(data.overviewJson);
      }
      showToast(`Đã gỡ "${sheet.title}" khỏi dự án (file Google Sheet gốc vẫn giữ nguyên).`);
    } catch {
      showToast("Lỗi kết nối khi gỡ link sheet.", "error");
    } finally {
      setDeletingSheetId(null);
    }
  }

  async function handleCopySheetLink(sheet: TikTokGoogleSheetItem) {
    try {
      await navigator.clipboard.writeText(sheet.url);
      setCopiedSheetId(sheet.id);
      showToast("Đã copy link Google Sheet để gửi các phòng ban!");
      window.setTimeout(() => {
        setCopiedSheetId((prev) => (prev === sheet.id ? null : prev));
      }, 2000);
    } catch {
      showToast("Không copy tự động được — hãy bấm Mở Sheet gốc.", "error");
    }
  }

  function renderGoogleSheetTabsStrip(inFullscreen: boolean) {
    if (googleSheets.length === 0) return null;
    return (
      <div
        data-testid={
          inFullscreen ? "tt-fs-gsheet-tabs-strip" : "tt-gsheet-tabs-strip"
        }
        className={`flex items-center gap-1.5 overflow-x-auto ${
          inFullscreen ? "py-1" : "pt-2.5 border-t border-emerald-100"
        }`}
      >
        {googleSheets.map((sheet, idx) => {
          const isActive = resolvedActiveGoogleSheet?.id === sheet.id;
          return (
            <div
              key={sheet.id}
              data-testid={
                inFullscreen
                  ? `tt-fs-gsheet-tab-${idx + 1}`
                  : `tt-gsheet-tab-${idx + 1}`
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shrink-0 max-w-[260px] transition ${
                isActive
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                  : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveGoogleSheetId(sheet.id)}
                className="inline-flex items-center gap-1.5 min-w-0 cursor-pointer"
                title={sheet.url}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 opacity-90" />
                <span className="truncate">{sheet.title}</span>
                {sheet.isPublishedReadOnly && (
                  <span
                    title="Link chỉ xem (pubhtml)"
                    className={`rounded px-1 py-0.5 text-[9px] font-black shrink-0 ${
                      isActive
                        ? "bg-amber-300 text-slate-950"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    Chỉ xem
                  </span>
                )}
              </button>

              {!inFullscreen && (
                <>
                  <button
                    type="button"
                    onClick={() => startEditGoogleSheet(sheet)}
                    title="Đổi tên hoặc đổi link Sheet này"
                    className={`p-0.5 rounded hover:bg-black/15 cursor-pointer shrink-0 ${
                      isActive ? "text-white/85" : "text-slate-400 hover:text-slate-700"
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={deletingSheetId === sheet.id}
                    onClick={() => void handleDeleteGoogleSheet(sheet)}
                    title="Gỡ link Sheet này khỏi dự án"
                    className={`p-0.5 rounded hover:bg-black/15 cursor-pointer shrink-0 ${
                      isActive ? "text-white/85" : "text-slate-400 hover:text-rose-600"
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          );
        })}

        {!inFullscreen && (
          <button
            type="button"
            data-testid="tt-gsheet-add-more-tab-btn"
            onClick={() => {
              cancelEditGoogleSheet();
              window.setTimeout(() => urlInputRef.current?.focus(), 20);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 px-2.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm sheet
          </button>
        )}
      </div>
    );
  }

  // ==========================
  // 2. BẢNG 9 CỘT NỘI BỘ (GIỮ NGUYÊN 100% ĐỂ KHÔNG MẤT KỊCH BẢN CŨ)
  // ==========================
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

  const [draftsByTaskId, setDraftsByTaskId] = useState<
    Record<string, MediaBriefItem>
  >({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);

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

  function renderInternalSheetTabsStrip(inFullscreen: boolean) {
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
      {/* ================================================================
          CHẾ ĐỘ CHÍNH: GOOGLE SHEET MULTI-SHEET ĐỒNG BỘ 2 CHIỀU REALTIME
         ================================================================ */}
      {workspaceMode === "GOOGLE_SHEET" ? (
        <>
          {/* Thanh Multi-sheet — Nơi dán link Google Sheet & chuyển qua lại nhiều sheet */}
          <div className="bg-white rounded-2xl border-2 border-emerald-200/80 p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0">
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Quản lý file</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Gắn 1 hoặc nhiều link Google Sheet để hiển thị y hệt &amp;
                  chỉnh sửa đồng bộ 2 chiều tức thì với các phòng ban ngay trong
                  phần mềm.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Bộ chuyển gọn giữa Google Sheet (chính) và Bảng 9 cột nội bộ */}
                <div
                  data-testid="tt-scripts-mode-switcher"
                  className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5"
                >
                  <button
                    type="button"
                    data-testid="tt-mode-google-sheet-btn"
                    onClick={() => setWorkspaceMode("GOOGLE_SHEET")}
                    className="rounded-lg bg-emerald-600 text-white px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Google Sheet ({googleSheets.length})
                  </button>
                  <button
                    type="button"
                    data-testid="tt-mode-internal-9col-btn"
                    onClick={() => setWorkspaceMode("INTERNAL_9COL")}
                    className="rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Bảng 9 cột ({activeTasks.length})
                  </button>
                </div>

                {resolvedActiveGoogleSheet && (
                  <>
                    <button
                      type="button"
                      data-testid="tt-gsheet-fullscreen-btn"
                      onClick={() => setGsFullscreenOpen(true)}
                      className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-emerald-600" />
                      Phóng to Sheet
                    </button>

                    {onOrderFromGoogleSheet && (
                      <button
                        type="button"
                        data-testid="tt-gsheet-order-shoot-btn"
                        onClick={() =>
                          onOrderFromGoogleSheet(resolvedActiveGoogleSheet)
                        }
                        className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Order Quay từ Sheet này
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Thanh dán link Google Sheet 1 dòng ngay trong khung xanh lá */}
            <form
              onSubmit={(e) => void handleSubmitGoogleSheet(e)}
              data-testid="tt-gsheet-link-form"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              <div className="relative flex-1 min-w-[260px]">
                <Link2 className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={urlInputRef}
                  type="text"
                  data-testid="tt-gsheet-url-input"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  onPaste={(e) => void handlePasteSheetUrls(e)}
                  placeholder="Dán 1 hoặc nhiều link Google Sheet (https://docs.google.com/spreadsheets/d/.../edit)..."
                  className="w-full rounded-xl border border-emerald-200 bg-emerald-50/35 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition"
                />
              </div>

              <input
                type="text"
                data-testid="tt-gsheet-title-input"
                value={sheetTitleInput}
                onChange={(e) => setSheetTitleInput(e.target.value)}
                placeholder="Tên file / sheet (VD: Kịch bản T12)"
                className="w-full sm:w-52 rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400"
              />

              <button
                type="submit"
                data-testid="tt-gsheet-submit-btn"
                disabled={submittingSheet}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 transition"
              >
                {editingSheetId ? (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    {submittingSheet ? "Đang lưu..." : "Cập nhật link"}
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    {submittingSheet ? "Đang gắn..." : "Thêm Sheet"}
                  </>
                )}
              </button>

              {editingSheetId && (
                <button
                  type="button"
                  onClick={cancelEditGoogleSheet}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-3 py-2 text-xs font-bold cursor-pointer shrink-0"
                >
                  Hủy
                </button>
              )}

              {!editingSheetId &&
                fallbackPlanSheetUrl &&
                !hasPlanSheetAlreadyLinked && (
                  <button
                    type="button"
                    disabled={submittingSheet}
                    onClick={() =>
                      void handleSubmitGoogleSheet(undefined, {
                        url: fallbackPlanSheetUrl,
                        title: `Kịch bản TikTok • ${project.name}`,
                      })
                    }
                    className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    Lấy link Sheet từ Tổng quan
                  </button>
                )}
            </form>

            {/* Dải Tab chuyển qua lại nhiều Google Sheet đã gắn */}
            {renderGoogleSheetTabsStrip(false)}
          </div>

          {/* Khu vực bên dưới: Hiển thị giao diện Google Sheet trực tiếp đồng bộ 2 chiều */}
          {!resolvedActiveGoogleSheet ? (
            <div
              data-testid="tt-gsheet-empty-state"
              className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-xl mx-auto">
                <p className="text-sm font-extrabold text-slate-900">
                  Chưa gắn link Google Sheet nào cho TikTok của dự án này
                </p>
                <p className="text-xs text-slate-500">
                  Dán link Google Sheet vào ô phía trên để hiển thị y hệt giao
                  diện Google Sheets ngay tại đây — mọi chỉnh sửa trên phần mềm
                  hay trên Google Sheet của các phòng ban đều đồng bộ realtime 2
                  chiều.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-3xl mx-auto text-left pt-1">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-black text-emerald-700">
                    Bước 1 · Mở quyền chỉnh sửa
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Trong Google Sheet bấm <strong>Chia sẻ</strong> →{" "}
                    <strong>Bất kỳ ai có đường liên kết</strong> → chọn{" "}
                    <strong>Người chỉnh sửa</strong>.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-black text-emerald-700">
                    Bước 2 · Dán link phía trên
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Copy link Google Sheet rồi dán vào ô{" "}
                    <strong>Dán link Google Sheet</strong> và bấm{" "}
                    <strong>+ Gắn Sheet</strong> (có thể gắn nhiều sheet).
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1">
                  <div className="text-[11px] font-black text-emerald-700">
                    Bước 3 · Sửa &amp; Đồng bộ 2 chiều
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Làm việc ngay trên khung bên dưới hoặc gửi link cho phòng
                    ban khác — dữ liệu, công thức, màu sắc, nhiều tab luôn khớp
                    100%.
                  </p>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => urlInputRef.current?.focus()}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Dán link Google Sheet ngay
                </button>
              </div>
            </div>
          ) : (
            <div
              data-testid="tt-gsheet-embed-panel"
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col"
            >
              {/* Thanh điều khiển gọn ngay trên khung Google Sheet */}
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-extrabold text-slate-900 truncate max-w-[260px]">
                    {resolvedActiveGoogleSheet.title}
                  </span>

                  {activeEmbedInfo?.isPublishedReadOnly ? (
                    <span
                      data-testid="tt-gsheet-readonly-warning"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 text-amber-900 px-2 py-0.5 text-[10.5px] font-bold"
                    >
                      <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                      Link pubhtml chỉ xem — đổi sang link /edit để sửa 2 chiều
                    </span>
                  ) : activeEmbedInfo?.isGoogleSheet ? (
                    <span
                      data-testid="tt-gsheet-sync-badge"
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 px-2 py-0.5 text-[10.5px] font-bold"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Đồng bộ 2 chiều Google Sheets
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 text-sky-800 px-2 py-0.5 text-[10.5px] font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                      Bảng tính nhúng trực tiếp
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {activeEmbedInfo?.isGoogleSheet &&
                    !activeEmbedInfo.isPublishedReadOnly && (
                      <div
                        data-testid="tt-gsheet-view-toggle"
                        className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]"
                      >
                        <button
                          type="button"
                          data-testid="tt-gsheet-style-full"
                          onClick={() => setFrameStyle("FULL")}
                          className={`rounded-md px-2 py-1 font-bold cursor-pointer transition ${
                            frameStyle === "FULL"
                              ? "bg-emerald-600 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          Đầy đủ công cụ
                        </button>
                        <button
                          type="button"
                          data-testid="tt-gsheet-style-minimal"
                          onClick={() => setFrameStyle("MINIMAL")}
                          className={`rounded-md px-2 py-1 font-bold cursor-pointer transition ${
                            frameStyle === "MINIMAL"
                              ? "bg-emerald-600 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          Gọn
                        </button>
                      </div>
                    )}

                  <button
                    type="button"
                    onClick={() =>
                      startEditGoogleSheet(resolvedActiveGoogleSheet)
                    }
                    title="Đổi tên hoặc đổi link Sheet"
                    className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    Sửa link
                  </button>

                  <button
                    type="button"
                    data-testid="tt-gsheet-reload-btn"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    title="Tải lại khung Google Sheet"
                    className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Tải lại
                  </button>

                  <button
                    type="button"
                    data-testid="tt-gsheet-copy-btn"
                    onClick={() =>
                      void handleCopySheetLink(resolvedActiveGoogleSheet)
                    }
                    className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedSheetId === resolvedActiveGoogleSheet.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        Đã copy
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy link
                      </>
                    )}
                  </button>

                  <a
                    href={resolvedActiveGoogleSheet.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="tt-gsheet-open-external"
                    className="rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Mở Sheet gốc
                  </a>

                  <button
                    type="button"
                    onClick={() => setGsFullscreenOpen(true)}
                    title="Phóng to toàn màn hình"
                    className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 p-1.5 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={deletingSheetId === resolvedActiveGoogleSheet.id}
                    onClick={() =>
                      void handleDeleteGoogleSheet(resolvedActiveGoogleSheet)
                    }
                    title="Gỡ link Sheet khỏi dự án"
                    className="rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-500 p-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Khung nhúng trực tiếp Google Sheets — hiển thị y hệt & sửa đồng bộ 2 chiều */}
              <div className="relative w-full h-[78vh] min-h-[640px] bg-white">
                {isIframeLoading && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/85 backdrop-blur-[1px] pointer-events-none">
                    <RefreshCw className="w-5 h-5 text-emerald-600 animate-spin" />
                    <span className="text-xs font-bold text-slate-600">
                      Đang tải Google Sheet trực tiếp...
                    </span>
                  </div>
                )}

                <iframe
                  key={activeIframeKey}
                  data-testid="tt-gsheet-iframe"
                  src={activeIframeSrc}
                  title={resolvedActiveGoogleSheet.title}
                  onLoad={() => setIframeLoadedKey(activeIframeKey)}
                  allow="clipboard-read; clipboard-write"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="w-full h-full border-0 block bg-white"
                />
              </div>

              {/* Ghi chú 1 dòng về quyền đồng bộ 2 chiều */}
              <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  Mọi chỉnh sửa tại đây hay trên Google Sheet đều tự động đồng bộ
                  tức thì. Nếu khung báo cần quyền truy cập, mở{" "}
                  <strong>Sheet gốc → Chia sẻ → Bất kỳ ai có đường liên kết → Người chỉnh sửa</strong>.
                </span>
                <span className="text-[10.5px] text-slate-400 shrink-0">
                  Link đang gắn:{" "}
                  <a
                    href={resolvedActiveGoogleSheet.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-700 hover:underline font-medium"
                  >
                    {resolvedActiveGoogleSheet.spreadsheetId
                      ? `docs.google.com/.../${resolvedActiveGoogleSheet.spreadsheetId.slice(0, 12)}...`
                      : resolvedActiveGoogleSheet.url.slice(0, 42)}
                  </a>
                </span>
              </div>
            </div>
          )}

          {/* Modal Phóng to toàn màn hình cho Google Sheet Multi-sheet */}
          {gsFullscreenOpen &&
            resolvedActiveGoogleSheet &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                role="dialog"
                aria-modal="true"
                data-testid="tt-gsheet-fullscreen-modal"
                className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-3"
              >
                <div
                  className="fixed inset-0 clay-backdrop"
                  onClick={() => setGsFullscreenOpen(false)}
                />
                <div className="relative z-10 w-[98vw] max-w-[1720px] h-[95vh] clay-modal rounded-[24px] flex flex-col overflow-hidden bg-white">
                  <div className="px-4 py-2.5 clay-modal-header space-y-1.5 shrink-0 border-b border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                          {resolvedActiveGoogleSheet.title}
                        </span>
                        {!activeEmbedInfo?.isPublishedReadOnly &&
                          activeEmbedInfo?.isGoogleSheet && (
                            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 px-2 py-0.5 text-[10.5px] font-bold shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Đồng bộ 2 chiều
                            </span>
                          )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeEmbedInfo?.isGoogleSheet &&
                          !activeEmbedInfo.isPublishedReadOnly && (
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setFrameStyle("FULL")}
                                className={`rounded-md px-2 py-1 font-bold cursor-pointer ${
                                  frameStyle === "FULL"
                                    ? "bg-emerald-600 text-white"
                                    : "text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                Đầy đủ
                              </button>
                              <button
                                type="button"
                                onClick={() => setFrameStyle("MINIMAL")}
                                className={`rounded-md px-2 py-1 font-bold cursor-pointer ${
                                  frameStyle === "MINIMAL"
                                    ? "bg-emerald-600 text-white"
                                    : "text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                Gọn
                              </button>
                            </div>
                          )}

                        <button
                          type="button"
                          onClick={() => setReloadNonce((n) => n + 1)}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Tải lại
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopySheetLink(resolvedActiveGoogleSheet)
                          }
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy link
                        </button>

                        <a
                          href={resolvedActiveGoogleSheet.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Mở Sheet gốc
                        </a>

                        {onOrderFromGoogleSheet && (
                          <button
                            type="button"
                            onClick={() => {
                              setGsFullscreenOpen(false);
                              onOrderFromGoogleSheet(resolvedActiveGoogleSheet);
                            }}
                            className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Order Quay
                          </button>
                        )}

                        <button
                          type="button"
                          data-testid="tt-gsheet-fs-close-btn"
                          onClick={() => setGsFullscreenOpen(false)}
                          className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Thu gọn
                        </button>
                      </div>
                    </div>

                    {renderGoogleSheetTabsStrip(true)}
                  </div>

                  <div className="flex-1 bg-white relative">
                    <iframe
                      key={`fs-${activeIframeKey}`}
                      src={activeIframeSrc}
                      title={`${resolvedActiveGoogleSheet.title} (Toàn màn hình)`}
                      allow="clipboard-read; clipboard-write"
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-full h-full border-0 block bg-white"
                    />
                  </div>
                </div>
              </div>,
              document.body
            )}
        </>
      ) : (
        /* ================================================================
           CHẾ ĐỘ PHỤ: BẢNG 9 CỘT NỘI BỘ (GIỮ NGUYÊN KỊCH BẢN CŨ)
           ================================================================ */
        <>
          <div className="bg-white rounded-2xl border-2 border-emerald-200/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  Kịch bản chi tiết TikTok — Bảng 9 cột nội bộ ({openTasksList.length} sheet đang mở)
                </h2>
                <p className="text-xs text-slate-500">
                  Chọn mở song song nhiều tập dạng thanh sheet để viết &amp; rà soát kịch bản 9 cột cho cả buổi quay, rồi Order Quay gộp 1 chạm.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
                  <button
                    type="button"
                    data-testid="tt-mode-google-sheet-btn"
                    onClick={() => setWorkspaceMode("GOOGLE_SHEET")}
                    className="rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Google Sheet ({googleSheets.length})
                  </button>
                  <button
                    type="button"
                    data-testid="tt-mode-internal-9col-btn"
                    onClick={() => setWorkspaceMode("INTERNAL_9COL")}
                    className="rounded-lg bg-slate-900 text-white px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Bảng 9 cột ({activeTasks.length})
                  </button>
                </div>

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

            {renderInternalSheetTabsStrip(false)}
          </div>

          {!activeTask || !activeBriefItem ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700">
                Chưa có tập TikTok nào để mở kịch bản
              </p>
              <p className="text-xs text-slate-500">
                Hãy tạo tập mới trong <strong>Kế hoạch nội dung</strong> hoặc bấm{" "}
                <strong>+ Tập mới</strong> phía trên.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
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
                  className="fixed inset-0 clay-backdrop"
                  onClick={() => {
                    closePicker();
                    setFullscreenOpen(false);
                  }}
                />
                <div className="relative z-10 w-[98vw] max-w-[1640px] h-[94vh] clay-modal rounded-[28px] flex flex-col overflow-hidden">
                  <div className="px-4 sm:px-5 py-3 clay-modal-header space-y-2 shrink-0">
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

                    {renderInternalSheetTabsStrip(true)}
                  </div>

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
                className="fixed z-[130] overflow-y-auto rounded-[22px] clay-popover p-3.5 space-y-2.5 text-xs"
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
        </>
      )}
    </div>
  );
}
