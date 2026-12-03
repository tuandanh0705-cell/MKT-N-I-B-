"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Clapperboard,
  ExternalLink,
  Film,
  Layers,
  Save,
  Scissors,
  Sparkles,
  X,
} from "lucide-react";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { VideoScriptBriefEditor } from "@/components/video-script-brief-editor";
import { useToast } from "@/components/toast-provider";
import { getAllowedContentStatusesForRole } from "@/lib/content-plan";
import {
  getVnDateString,
  getVnTimeString,
  parseVnDateTimeLocalToIso,
} from "@/lib/dates";
import {
  VIDEO_ORDER_KIND_META,
  createDefaultEditScript,
  createDefaultShootScript,
  type MediaBriefItem,
  type VideoOrderKind,
} from "@/lib/media-brief";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import {
  buildShootScriptFromEpisodeMeta,
  getNextEpisodeNumberForSeries,
  getOrInitEpisodeVideoBriefItem,
  getSeriesBadgeClass,
  getTikTokOptions,
  normalizeTikTokEpisodeMeta,
  type TikTokEpisodeMeta,
  type TikTokSeriesItem,
} from "@/lib/tiktok-plan";
import type { SimpleProject, SimpleUser, TaskItem } from "@/types/crm";
import type { TaskStatus, UserRole } from "@/generated/prisma/client";

export interface TikTokEpisodePrefill {
  seriesId?: string;
  industries?: string[];
  episodeNumber?: number;
  publishDate?: string;
}

interface TikTokEpisodeModalProps {
  open: boolean;
  project: SimpleProject;
  seriesList: TikTokSeriesItem[];
  allTikTokTasks: TaskItem[];
  users: SimpleUser[];
  currentUserId: string;
  currentUserRole?: UserRole;
  task: TaskItem | null;
  prefill?: TikTokEpisodePrefill | null;
  initialTab?: "BRIEF" | "SCRIPT";
  onClose: () => void;
  onSaved: (task: TaskItem, isNew: boolean) => void;
  onOpenInMultiSheet?: (taskId: string) => void;
  onOrderVideoShoot?: (task: TaskItem, briefItem: MediaBriefItem) => void;
}

export function TikTokEpisodeModal(props: TikTokEpisodeModalProps) {
  if (!props.open) return null;
  const modalKey = `${props.task?.id || "new"}-${props.prefill?.seriesId || ""}-${props.prefill?.episodeNumber || ""}-${props.initialTab || "BRIEF"}`;
  return <TikTokEpisodeModalInner key={modalKey} {...props} />;
}

function TikTokEpisodeModalInner({
  project,
  seriesList,
  allTikTokTasks,
  users,
  currentUserId,
  currentUserRole = "MEMBER",
  task,
  prefill,
  initialTab = "BRIEF",
  onClose,
  onSaved,
  onOpenInMultiSheet,
  onOrderVideoShoot,
}: TikTokEpisodeModalProps) {
  const { showToast } = useToast();
  const tiktokOptions = getTikTokOptions(project.overviewJson);

  const existingMeta = task ? normalizeTikTokEpisodeMeta(task.tiktokMetaJson) : null;
  const defaultSeriesId =
    existingMeta?.seriesId || prefill?.seriesId || seriesList[0]?.id || "";
  const defaultSeries = seriesList.find((s) => s.id === defaultSeriesId) || null;

  const [activeTab, setActiveTab] = useState<"BRIEF" | "SCRIPT">(initialTab);
  const [seriesId, setSeriesId] = useState(defaultSeriesId);
  const [industries, setIndustries] = useState<string[]>(() => {
    if (existingMeta && existingMeta.industries.length > 0) {
      return existingMeta.industries;
    }
    if (prefill?.industries && prefill.industries.length > 0) {
      return prefill.industries;
    }
    return defaultSeries?.industries ? [...defaultSeries.industries] : [];
  });
  const [episodeNumber, setEpisodeNumber] = useState<string>(() => {
    if (existingMeta?.episodeNumber) return String(existingMeta.episodeNumber);
    if (prefill?.episodeNumber) return String(prefill.episodeNumber);
    return String(
      getNextEpisodeNumberForSeries(allTikTokTasks, defaultSeriesId || undefined)
    );
  });
  const [title, setTitle] = useState(task?.title || "");
  const [publishDate, setPublishDate] = useState(() =>
    task?.scheduledPublishAt
      ? getVnDateString(new Date(task.scheduledPublishAt))
      : prefill?.publishDate || ""
  );
  const [publishTime, setPublishTime] = useState(() =>
    task?.scheduledPublishAt
      ? getVnTimeString(task.scheduledPublishAt, "19:30")
      : "19:30"
  );
  const [settingFormat, setSettingFormat] = useState(
    existingMeta?.settingFormat ||
      task?.postFormat ||
      tiktokOptions.formats[0] ||
      "Quay & Dựng (VJ)"
  );
  const [status, setStatus] = useState<TaskStatus>(task?.status || "DRAFT");
  const [assigneeIds, setAssigneeIds] = useState<string[]>(() =>
    task ? getTaskAssigneeIds(task) : [currentUserId]
  );

  const [hook, setHook] = useState(existingMeta?.hook || "");
  const [storyline, setStoryline] = useState(existingMeta?.storyline || "");
  const [textOnScreen, setTextOnScreen] = useState(
    existingMeta?.textOnScreen || ""
  );
  const [ctaComment, setCtaComment] = useState(existingMeta?.ctaComment || "");
  const [audioSfx, setAudioSfx] = useState(existingMeta?.audioSfx || "");
  const [verificationNote, setVerificationNote] = useState(
    existingMeta?.verificationNote || ""
  );
  const [caption, setCaption] = useState(task?.caption || "");
  const [productLink, setProductLink] = useState(task?.productLink || "");

  // Kịch bản chi tiết 9 cột gắn trực tiếp vào tập
  const [videoBriefItem, setVideoBriefItem] = useState<MediaBriefItem>(() =>
    task
      ? getOrInitEpisodeVideoBriefItem(task, defaultSeries)
      : {
          id: `tt-vid-new-${Date.now()}`,
          ratio: "1080 × 1920 (9:16 TikTok / Reels / Story)",
          content: "",
          sampleUrl: defaultSeries?.refUrl || "",
          note: "",
          videoKind: "SHOOT_AND_EDIT",
          shootScript: createDefaultShootScript(),
        }
  );
  const [scriptDirty, setScriptDirty] = useState(
    Boolean(task?.mediaBriefItemsJson)
  );
  const [saving, setSaving] = useState(false);

  const selectedSeries = useMemo(
    () => seriesList.find((s) => s.id === seriesId) || null,
    [seriesList, seriesId]
  );

  const allIndustryOptions = useMemo(() => {
    const out = [...tiktokOptions.industries];
    for (const ind of industries) {
      if (!out.some((o) => o.toLowerCase() === ind.toLowerCase())) {
        out.push(ind);
      }
    }
    return out;
  }, [tiktokOptions.industries, industries]);

  function handleChangeSeries(nextSeriesId: string) {
    setSeriesId(nextSeriesId);
    const matched = seriesList.find((s) => s.id === nextSeriesId);
    if (matched) {
      if (matched.industries.length > 0 && industries.length === 0) {
        setIndustries([...matched.industries]);
      }
      if (!task) {
        setEpisodeNumber(
          String(getNextEpisodeNumberForSeries(allTikTokTasks, nextSeriesId))
        );
      }
    }
  }

  function toggleIndustry(val: string) {
    const exists = industries.some((x) => x.toLowerCase() === val.toLowerCase());
    if (exists) {
      setIndustries(industries.filter((x) => x.toLowerCase() !== val.toLowerCase()));
    } else {
      setIndustries([...industries, val]);
    }
  }

  function buildMetaSnapshot(): TikTokEpisodeMeta {
    const parsedEp = Number(episodeNumber);
    return {
      seriesId: seriesId || undefined,
      seriesName: selectedSeries?.name || existingMeta?.seriesName || undefined,
      industries,
      episodeNumber:
        Number.isFinite(parsedEp) && parsedEp > 0 ? Math.trunc(parsedEp) : null,
      hook: hook.trim(),
      storyline: storyline.trim(),
      textOnScreen: textOnScreen.trim(),
      ctaComment: ctaComment.trim(),
      audioSfx: audioSfx.trim(),
      verificationNote: verificationNote.trim(),
      settingFormat: settingFormat.trim(),
    };
  }

  function handleSyncFromBriefToScript() {
    const meta = buildMetaSnapshot();
    const generated = buildShootScriptFromEpisodeMeta(
      title.trim() || "Tập TikTok",
      meta,
      selectedSeries
    );
    setVideoBriefItem((prev) => ({
      ...prev,
      videoKind: "SHOOT_AND_EDIT",
      sampleUrl: prev.sampleUrl || selectedSeries?.refUrl || "",
      note: prev.note || meta.verificationNote || "",
      shootScript: generated,
    }));
    setScriptDirty(true);
    setActiveTab("SCRIPT");
    showToast("Đã đổ Hook, Mạch kể chuyện, Text on screen & Câu chốt sang bảng 9 cột!");
  }

  function handleSwitchVideoKind(nextKind: VideoOrderKind) {
    setVideoBriefItem((prev) => ({
      ...prev,
      videoKind: nextKind,
      shootScript:
        nextKind === "SHOOT_AND_EDIT"
          ? prev.shootScript ?? createDefaultShootScript()
          : prev.shootScript,
      editScript:
        nextKind === "EDIT_ONLY"
          ? prev.editScript ?? createDefaultEditScript()
          : prev.editScript,
    }));
    setScriptDirty(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast("Vui lòng nhập tên tập TikTok.", "error");
      return;
    }

    const meta = buildMetaSnapshot();
    const scheduledIso = publishDate
      ? parseVnDateTimeLocalToIso(`${publishDate}T${publishTime || "19:30"}`)
      : null;

    const descSummary = [
      meta.seriesName ? `Series: ${meta.seriesName}` : null,
      meta.episodeNumber ? `Tập ${meta.episodeNumber}` : null,
      meta.hook ? `Hook 3–5s: ${meta.hook}` : null,
      meta.storyline ? `Mạch kể chuyện: ${meta.storyline}` : null,
      meta.ctaComment ? `Câu chốt/CTA: ${meta.ctaComment}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const statusChanged = task && status !== task.status;
    let workflowAction: string | undefined;
    if (statusChanged) {
      if (status === "WAITING_APPROVAL") {
        workflowAction = "SUBMIT_FOR_REVIEW";
      } else if (status === "APPROVED_FINAL" && currentUserRole === "LEADER") {
        workflowAction = "APPROVE";
      } else if (status === "PUBLISHED") {
        workflowAction = "MARK_PUBLISHED";
      } else if (status === "DONE") {
        workflowAction = "MARK_DONE";
      }
    }

    const payload: Record<string, unknown> = {
      title: cleanTitle,
      platform: "TikTok",
      taskType: "CONTENT_SOCIAL",
      isMediaOrder: false,
      contentAngle: meta.seriesName || null,
      contentPillar: meta.seriesName || null,
      postFormat: meta.settingFormat || "Video",
      ...(workflowAction
        ? {
            action: workflowAction,
            ...(workflowAction === "SUBMIT_FOR_REVIEW" && task
              ? {
                  notifyUrl: `/projects/${project.slug}?channel=TIKTOK&taskId=${task.id}`,
                }
              : {}),
          }
        : { status }),
      isAired: status === "PUBLISHED",
      assigneeIds,
      assigneeId: assigneeIds[0] || null,
      scheduledPublishAt: scheduledIso,
      caption: caption.trim() || null,
      productLink: productLink.trim() || null,
      description: descSummary || null,
      tiktokMetaJson: meta,
      ...(scriptDirty ? { mediaBriefItemsJson: [videoBriefItem] } : {}),
    };

    setSaving(true);
    try {
      const res = await fetch(task ? `/api/tasks/${task.id}` : "/api/tasks", {
        method: task ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(task ? payload : { ...payload, projectId: project.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được tập TikTok.", "error");
        return;
      }
      onSaved(data.task, !task);
      showToast(
        task
          ? `Đã cập nhật tập "${cleanTitle}"!`
          : `Đã tạo tập TikTok "${cleanTitle}"!`
      );
      onClose();
    } catch {
      showToast("Lỗi kết nối máy chủ khi lưu tập TikTok.", "error");
    } finally {
      setSaving(false);
    }
  }

  const currentVideoKind: VideoOrderKind =
    videoBriefItem.videoKind === "EDIT_ONLY" ? "EDIT_ONLY" : "SHOOT_AND_EDIT";

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="tiktok-episode-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
    >
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-5xl max-h-[92vh] clay-modal rounded-[28px] flex flex-col overflow-hidden"
      >
        {/* Header Sunny Clay */}
        <div className="px-4 sm:px-5 py-3.5 clay-modal-header text-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white clay-squircle flex items-center justify-center shrink-0">
              <Film className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-black truncate text-slate-900">
                {task
                  ? `${episodeNumber ? `Tập ${episodeNumber} · ` : ""}${task.title}`
                  : "Tạo tập TikTok & Kịch bản chi tiết"}
              </div>
              <div className="text-[11px] font-semibold text-blue-700/80 truncate">
                Dự án {project.name} • TikTok Workspace
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {task && onOpenInMultiSheet && (
              <button
                type="button"
                onClick={() => {
                  const id = task.id;
                  onClose();
                  onOpenInMultiSheet(id);
                }}
                className="clay-pill rounded-full hover:bg-blue-50 text-blue-800 px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition"
              >
                Mở Multi-sheet
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-2 rounded-full bg-white/80 hover:bg-white text-slate-600 hover:text-slate-900 shadow-sm cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2 Tab chính trong Popup: Khung ý tập | Kịch bản 9 cột */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-blue-100/80 bg-[#F4F8FE] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex rounded-2xl bg-white/80 border border-white p-1 gap-1 shadow-sm">
            <button
              type="button"
              data-testid="tt-modal-tab-brief"
              onClick={() => setActiveTab("BRIEF")}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                activeTab === "BRIEF"
                  ? "clay-nav-active"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              1. Khung ý &amp; Nội dung tập
            </button>
            <button
              type="button"
              data-testid="tt-modal-tab-script"
              onClick={() => setActiveTab("SCRIPT")}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                activeTab === "SCRIPT"
                  ? "clay-nav-active"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              2. Kịch bản chi tiết (9 cột)
            </button>
          </div>

          <button
            type="button"
            data-testid="tt-ep-sync-from-meta-btn"
            onClick={handleSyncFromBriefToScript}
            className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            ⚡ Đổ Khung ý sang Kịch bản 9 cột
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {activeTab === "BRIEF" ? (
            <>
              {/* Nhắc nhanh định vị của Series đang chọn */}
              {selectedSeries && (
                <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${getSeriesBadgeClass(
                        selectedSeries.name
                      )}`}
                    >
                      <Layers className="w-3 h-3" />
                      Series: {selectedSeries.name}
                    </span>
                    {selectedSeries.refUrl &&
                      /^https?:\/\//i.test(selectedSeries.refUrl) && (
                        <a
                          href={selectedSeries.refUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Ref Series
                        </a>
                      )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-700">
                    <div>
                      <strong className="text-violet-950">Nhân vật:</strong>{" "}
                      {selectedSeries.persona || "—"}
                    </div>
                    <div>
                      <strong className="text-violet-950">Insight / Nỗi lo:</strong>{" "}
                      {selectedSeries.insight || "—"}
                    </div>
                    <div>
                      <strong className="text-violet-950">Định vị giá:</strong>{" "}
                      {selectedSeries.priceAnchor || "—"}
                    </div>
                  </div>
                </div>
              )}

              {/* Hàng 1: Series, Tập, Tên tập */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block font-bold text-slate-700 mb-1">
                    Series
                  </label>
                  <select
                    data-testid="tt-ep-series-select"
                    value={seriesId}
                    onChange={(e) => handleChangeSeries(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value="">-- Tập lẻ (không thuộc Series) --</option>
                    {seriesList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Số Tập
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    data-testid="tt-ep-number-input"
                    value={episodeNumber}
                    onChange={(e) => setEpisodeNumber(e.target.value)}
                    placeholder="VD: 1"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-extrabold text-center"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block font-bold text-slate-700 mb-1">
                    Tên tập <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="tt-ep-title-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Ngày đầu mẹ bỉm mở gian hàng TikTok Shop với 2 triệu..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Hàng 2: Ngành hàng (chọn nhiều) */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ngành hàng (chọn nhiều)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {allIndustryOptions.map((ind) => {
                    const active = industries.some(
                      (x) => x.toLowerCase() === ind.toLowerCase()
                    );
                    return (
                      <button
                        key={ind}
                        type="button"
                        onClick={() => toggleIndustry(ind)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                          active
                            ? "border-violet-600 bg-violet-600 text-white"
                            : "border-slate-200 bg-slate-50 hover:bg-violet-50 text-slate-700"
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {ind}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hàng 3: Ngày/Giờ đăng, Bối cảnh/Format, Trạng thái, PIC */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Ngày / Giờ đăng
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="date"
                      value={publishDate}
                      onChange={(e) => setPublishDate(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="time"
                      value={publishTime}
                      onChange={(e) => setPublishTime(e.target.value)}
                      className="w-24 rounded-xl border border-slate-200 px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Bối cảnh / Format
                  </label>
                  <select
                    value={settingFormat}
                    onChange={(e) => setSettingFormat(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    {tiktokOptions.formats.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Trạng thái
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    {getAllowedContentStatusesForRole(
                      currentUserRole,
                      task?.status ?? "DRAFT"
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
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    PIC phụ trách
                  </label>
                  <MultiAssigneePicker
                    users={users}
                    value={assigneeIds}
                    onChange={setAssigneeIds}
                    usePortal
                    placeholder="Chọn PIC..."
                  />
                </div>
              </div>

              {/* Khối Khung nội dung chuẩn TikTok (6 trường từ Sheet 2) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div className="text-xs font-extrabold text-slate-900">
                  🎬 Khung ý chi tiết tập TikTok
                </div>

                <div>
                  <label className="block font-bold text-rose-800 mb-1">
                    🎣 Hook (VJ nói 3–5 giây đầu)
                  </label>
                  <textarea
                    rows={2}
                    data-testid="tt-ep-hook"
                    value={hook}
                    onChange={(e) => setHook(e.target.value)}
                    placeholder="Câu mở đầu gây dừng lướt trong 3–5 giây đầu tiên..."
                    className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    📖 Mạch kể chuyện / Nội dung video
                  </label>
                  <textarea
                    rows={3}
                    data-testid="tt-ep-storyline"
                    value={storyline}
                    onChange={(e) => setStoryline(e.target.value)}
                    placeholder="Diễn biến chính: Nỗi đau → Bước xử lý → Bằng chứng thực tế..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      🔤 Text on screen
                    </label>
                    <textarea
                      rows={2}
                      data-testid="tt-ep-text-on-screen"
                      value={textOnScreen}
                      onChange={(e) => setTextOnScreen(e.target.value)}
                      placeholder="Các dòng chữ nổi bật chèn trên màn hình..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      💬 Câu chốt / kéo comment
                    </label>
                    <textarea
                      rows={2}
                      data-testid="tt-ep-cta"
                      value={ctaComment}
                      onChange={(e) => setCtaComment(e.target.value)}
                      placeholder="Câu hỏi chốt cuối video kích thích người xem bình luận / follow..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      🔊 Âm thanh / SFX
                    </label>
                    <input
                      type="text"
                      data-testid="tt-ep-sfx"
                      value={audioSfx}
                      onChange={(e) => setAudioSfx(e.target.value)}
                      placeholder="Nhạc nền trending, whoosh, tiếng ting nhấn số liệu..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      ✅ Ghi chú kiểm chứng
                    </label>
                    <input
                      type="text"
                      data-testid="tt-ep-verify"
                      value={verificationNote}
                      onChange={(e) => setVerificationNote(e.target.value)}
                      placeholder="Nguồn số liệu, lưu ý tránh vi phạm chính sách TikTok..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Caption đăng TikTok & Link sản phẩm / Demo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Caption đăng TikTok &amp; Hashtag
                  </label>
                  <textarea
                    rows={2}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Caption ngắn khi đăng clip kèm #hashtag..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Link Video / Demo / Clip đã Air
                  </label>
                  <input
                    type="url"
                    value={productLink}
                    onChange={(e) => setProductLink(e.target.value)}
                    placeholder="https://drive.google.com/... hoặc https://www.tiktok.com/@..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {/* Chọn Loại 1 Quay & Dựng / Loại 2 Dựng Video */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchVideoKind("SHOOT_AND_EDIT")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                      currentVideoKind === "SHOOT_AND_EDIT"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 hover:bg-white"
                    }`}
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    {VIDEO_ORDER_KIND_META.SHOOT_AND_EDIT.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchVideoKind("EDIT_ONLY")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                      currentVideoKind === "EDIT_ONLY"
                        ? "bg-violet-600 text-white"
                        : "text-slate-600 hover:bg-white"
                    }`}
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    {VIDEO_ORDER_KIND_META.EDIT_ONLY.label}
                  </button>
                </div>

                {task && onOrderVideoShoot && (
                  <button
                    type="button"
                    onClick={() => onOrderVideoShoot(task, videoBriefItem)}
                    className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    Order Quay / Dựng tập này
                  </button>
                )}
              </div>

              <VideoScriptBriefEditor
                videoIndex={0}
                videoKind={currentVideoKind}
                shootScript={videoBriefItem.shootScript}
                editScript={videoBriefItem.editScript}
                onChangeVideoKind={handleSwitchVideoKind}
                onChangeShootScript={(nextShoot) => {
                  setVideoBriefItem((prev) => ({
                    ...prev,
                    videoKind: "SHOOT_AND_EDIT",
                    shootScript: nextShoot,
                  }));
                  setScriptDirty(true);
                }}
                onChangeEditScript={(nextEdit) => {
                  setVideoBriefItem((prev) => ({
                    ...prev,
                    videoKind: "EDIT_ONLY",
                    editScript: nextEdit,
                  }));
                  setScriptDirty(true);
                }}
                showKindSwitcher={false}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            Mẹo: Viết xong Khung ý có thể bấm <strong>⚡ Đổ Khung ý sang Kịch bản 9 cột</strong> để tiết kiệm thời gian.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              data-testid="tt-ep-save-btn"
              disabled={saving}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? "Đang lưu..."
                : task
                  ? "Lưu thay đổi"
                  : "Tạo tập TikTok"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
