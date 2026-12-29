"use client";

import { useEffect, useState } from "react";
import {
  X,
  AlertTriangle,
  Building2,
  Plus,
  Camera,
  ClipboardList,
  Sparkles,
  MapPin,
} from "lucide-react";
import {
  TASK_TYPE_META,
  DEFAULT_CONTENT_PILLARS,
  ADHOC_TASK_CATEGORY_PRESETS,
} from "@/lib/constants";
import { EXTERNAL_DEPARTMENT_PRESETS } from "@/lib/external-order";
import { getProjectContentOptions } from "@/lib/content-plan";
import {
  getCompliantD7DateTimeLocal,
  getPresetDateTimeLocal,
  parseVnDateTimeLocalToIso,
} from "@/lib/dates";
import { useToast } from "@/components/toast-provider";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { PlatformLogo } from "@/components/platform-logo";
import { PublishChannelInput } from "@/components/publish-channel-input";
import type { DraftDemoImageItem } from "@/components/facebook-post-preview";
import {
  CreateTaskAdvancedSection,
  CreateTaskMediaAssigneeRow,
  CreateTaskMediaHeaderFields,
  CreateTaskMediaSpecsBlock,
} from "@/components/create-task-media-fields";
import {
  buildMediaBriefSummaryText,
  createDefaultEditScript,
  createDefaultShootScript,
  createEmptyMediaBriefItem,
  type MediaBriefItem,
  type VideoOrderKind,
} from "@/lib/media-brief";
import type {
  CapacityItem,
  LeaveRequestItem,
  ProjectChannelSuggestions,
  SimpleProject,
  SimpleUser,
  TaskItem,
} from "@/types/crm";
import type { TaskPriority, TaskType, UserRole } from "@/generated/prisma/client";

interface CreateTaskModalProps {
  open: boolean;
  onClose: () => void;
  projects: SimpleProject[];
  users: SimpleUser[];
  initialCapacity: CapacityItem[];
  channelSuggestions?: ProjectChannelSuggestions | null;
  currentUserId?: string;
  currentUserRole?: UserRole;
  leadProjectIds?: string[];
  defaultAssigneeId?: string;
  defaultProjectId?: string;
  defaultContentPillar?: string;
  defaultCampaignWeek?: number;
  defaultTitle?: string;
  defaultTaskType?: TaskType;
  defaultOrderMode?: "MEDIA" | "TASK" | "ADHOC";
  defaultVideoKind?: VideoOrderKind;
  defaultOutsideDepartment?: boolean;
  defaultParentTaskId?: string;
  defaultParentLabel?: string;
  defaultParentAssetsCount?: number;
  defaultMediaBriefItems?: MediaBriefItem[];
  defaultBriefUrl?: string;
  onCreated: (task: TaskItem) => void;
}

const NON_MEDIA_TASK_TYPES: TaskType[] = [
  "CONTENT_SOCIAL",
  "CONTENT_ADS",
  "CONTENT_WEB",
  "WEB_SEO",
  "ADS_CAMPAIGN",
  "SEEDING_SUPPORT",
  "OTHER",
];

function computeTimingWarning(
  dueAtValue: string,
  outsideDept: boolean,
  skipRule = false
): string | null {
  if (skipRule || !dueAtValue) return null;
  const due = new Date(dueAtValue);
  if (Number.isNaN(due.getTime())) return null;

  const warnings: string[] = [];
  const diffHours = (due.getTime() - Date.now()) / (1000 * 60 * 60);
  const minHours = outsideDept ? 7 * 24 : 48;
  if (diffHours < minHours) {
    warnings.push(
      outsideDept
        ? "Phòng ban ngoài cần đặt trước tối thiểu 7 ngày."
        : "Đặt dưới 2 ngày (48h) — tự động gắn nhãn Gấp."
    );
  }

  const day = due.getDay();
  if (day === 0 || day === 6) {
    warnings.push("Rơi vào T7/CN (Media nghỉ cuối tuần).");
  }
  return warnings.length > 0 ? warnings.join(" ") : null;
}

export function CreateTaskModal({
  open,
  onClose,
  projects,
  users,
  initialCapacity,
  channelSuggestions,
  currentUserId,
  currentUserRole,
  leadProjectIds,
  defaultAssigneeId,
  defaultProjectId,
  defaultContentPillar,
  defaultCampaignWeek,
  defaultTitle,
  defaultTaskType,
  defaultOrderMode,
  defaultVideoKind = "SHOOT_AND_EDIT",
  defaultOutsideDepartment = false,
  defaultParentTaskId,
  defaultParentLabel,
  defaultParentAssetsCount = 0,
  defaultMediaBriefItems,
  defaultBriefUrl,
  onCreated,
}: CreateTaskModalProps) {
  const { showToast } = useToast();

  const initialMode: "MEDIA" | "TASK" | "ADHOC" =
    defaultOrderMode === "MEDIA"
      ? "MEDIA"
      : defaultOrderMode === "ADHOC"
        ? "ADHOC"
        : defaultOrderMode === "TASK"
          ? "TASK"
          : defaultTaskType === "MEDIA_IMAGE" || defaultTaskType === "MEDIA_VIDEO"
            ? "MEDIA"
            : defaultTaskType === "OTHER" && !defaultProjectId
              ? "ADHOC"
              : "TASK";
  const initialIsMedia = initialMode === "MEDIA";
  const initialIsAdhoc = initialMode === "ADHOC";

  const [orderMode, setOrderMode] = useState<"MEDIA" | "TASK" | "ADHOC">(
    initialMode
  );
  const [adhocCategory, setAdhocCategory] = useState<string>(
    ADHOC_TASK_CATEGORY_PRESETS[0].label
  );
  const [projectId, setProjectId] = useState(
    initialIsAdhoc ? "" : (defaultProjectId ?? "")
  );
  const isTierScopedMember =
    currentUserRole === "MEMBER" && Array.isArray(leadProjectIds);
  const managedProjectIdSet = new Set(leadProjectIds ?? []);
  const taskSelectableProjects = isTierScopedMember
    ? projects.filter((p) => managedProjectIdSet.has(p.id))
    : projects;
  const canAssignOthersInCurrentMode =
    orderMode === "MEDIA" ||
    !isTierScopedMember ||
    (Boolean(projectId) && managedProjectIdSet.has(projectId));
  const selectableTaskUsers =
    !canAssignOthersInCurrentMode && currentUserId
      ? users.filter((u) => u.id === currentUserId)
      : users;

  const [title, setTitle] = useState(defaultTitle || "");
  const [taskType, setTaskType] = useState<TaskType>(
    defaultTaskType ||
      (initialIsMedia
        ? "MEDIA_IMAGE"
        : initialIsAdhoc
          ? "OTHER"
          : "CONTENT_SOCIAL")
  );
  const [videoOrderKind, setVideoOrderKind] =
    useState<VideoOrderKind>(defaultVideoKind);
  const [platform, setPlatform] = useState(
    initialIsAdhoc || defaultTaskType === "OTHER"
      ? "Việc ngoài / Sự kiện"
      : "Fanpage"
  );
  const [publishChannel, setPublishChannel] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>(() =>
    !initialIsMedia && defaultAssigneeId ? [defaultAssigneeId] : []
  );
  const [quantity, setQuantity] = useState(
    defaultMediaBriefItems && defaultMediaBriefItems.length > 0
      ? defaultMediaBriefItems.length
      : 1
  );
  const [mediaBriefItems, setMediaBriefItems] = useState<MediaBriefItem[]>(() =>
    defaultMediaBriefItems && defaultMediaBriefItems.length > 0
      ? defaultMediaBriefItems
      : [
          createEmptyMediaBriefItem(
            initialIsMedia && defaultTaskType === "MEDIA_VIDEO",
            undefined,
            undefined,
            defaultVideoKind
          ),
        ]
  );
  const [dueAt, setDueAt] = useState(() =>
    defaultOutsideDepartment
      ? getCompliantD7DateTimeLocal(17, 30)
      : getPresetDateTimeLocal(initialIsMedia ? 2 : 0, 17, 30)
  );
  const [briefLinkUrl, setBriefLinkUrl] = useState(defaultBriefUrl || "");
  const [draftDemoItems, setDraftDemoItems] = useState<DraftDemoImageItem[]>([]);
  const [description, setDescription] = useState("");

  // Tùy chọn mở rộng (thu gọn mặc định trừ khi mở từ ô Content Matrix)
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(defaultContentPillar || defaultCampaignWeek)
  );
  const [priority, setPriority] = useState<TaskPriority>("NORMAL");
  const [scheduledPublishAt, setScheduledPublishAt] = useState("");
  const [proposedBriefDueAt, setProposedBriefDueAt] = useState("");
  const [proposedPublishAt, setProposedPublishAt] = useState("");
  const [contentPillar, setContentPillar] = useState(defaultContentPillar || "");
  const [campaignWeek, setCampaignWeek] = useState<string>(
    defaultCampaignWeek ? String(defaultCampaignWeek) : ""
  );
  const [fbPostLayout, setFbPostLayout] = useState("SINGLE_SQUARE");
  const [isOutsideDepartment, setIsOutsideDepartment] = useState(
    Boolean(defaultOutsideDepartment)
  );
  const [externalSenderName, setExternalSenderName] = useState("");
  const [externalDepartment, setExternalDepartment] = useState(
    defaultOutsideDepartment ? EXTERNAL_DEPARTMENT_PRESETS[0] : ""
  );
  const [externalContact, setExternalContact] = useState("");
  const [caption, setCaption] = useState("");
  const [leavesOnDate, setLeavesOnDate] = useState<LeaveRequestItem[]>([]);

  const [timingWarning, setTimingWarning] = useState<string | null>(() =>
    computeTimingWarning(
      defaultOutsideDepartment
        ? getCompliantD7DateTimeLocal(17, 30)
        : getPresetDateTimeLocal(initialIsMedia ? 2 : 0, 17, 30),
      Boolean(defaultOutsideDepartment),
      initialIsAdhoc ||
        (defaultTaskType === "OTHER" && !defaultOutsideDepartment)
    )
  );
  const [capacity, setCapacity] = useState<CapacityItem[]>(initialCapacity);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeProjectId = projectId;
  const activeProject = activeProjectId
    ? projects.find((p) => p.id === activeProjectId)
    : undefined;
  const projectPillars = Array.isArray(activeProject?.contentPillarsJson)
    ? (activeProject?.contentPillarsJson as string[])
    : DEFAULT_CONTENT_PILLARS;

  const refDate = open ? (dueAt || scheduledPublishAt || "").slice(0, 10) : "";

  useEffect(() => {
    if (!refDate) return;
    let active = true;
    fetch(`/api/capacity?date=${refDate}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.capacity) setCapacity(data.capacity);
      })
      .catch(() => {});

    fetch(`/api/leaves?date=${refDate}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.leaves) setLeavesOnDate(data.leaves);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refDate]);

  const assigneeLeaveWarnings = leavesOnDate.filter((l) =>
    assigneeIds.includes(l.userId)
  );

  const selectedCapacities = capacity.filter((c) =>
    assigneeIds.includes(c.userId)
  );
  const projectPlatformOptions = getProjectContentOptions(
    activeProject?.overviewJson
  ).platforms;
  const isAdhocMode = orderMode === "ADHOC";
  const activeAdhocPreset =
    ADHOC_TASK_CATEGORY_PRESETS.find((p) => p.label === adhocCategory) ??
    ADHOC_TASK_CATEGORY_PRESETS[0];
  const isMediaOrder =
    orderMode === "MEDIA" ||
    (!isAdhocMode && (TASK_TYPE_META[taskType]?.isMediaOrderDefault ?? false));
  const isVideoBrief = isMediaOrder && taskType === "MEDIA_VIDEO";
  const skipTimingRuleForCurrent =
    isAdhocMode ||
    (orderMode === "TASK" && taskType === "OTHER" && !isOutsideDepartment);
  const todayFormatted = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  function switchMediaKind(kind: "MEDIA_IMAGE" | "MEDIA_VIDEO") {
    setTaskType(kind);
    const nextIsVid = kind === "MEDIA_VIDEO";
    setMediaBriefItems((prev) =>
      prev.map((it) => {
        if (nextIsVid) {
          const isImageDefault =
            it.ratio === "1:1 (Vuông)" ||
            it.ratio.startsWith("1200 × 1200");
          const nextKind = it.videoKind || videoOrderKind;
          return {
            ...it,
            ratio: isImageDefault
              ? "1080 × 1920 (9:16 TikTok / Reels / Story)"
              : it.ratio,
            videoKind: nextKind,
            shootScript:
              nextKind === "SHOOT_AND_EDIT"
                ? it.shootScript ?? createDefaultShootScript()
                : it.shootScript,
            editScript:
              nextKind === "EDIT_ONLY"
                ? it.editScript ?? createDefaultEditScript()
                : it.editScript,
          };
        }
        const isVidDefault =
          it.ratio === "9:16 (TikTok / Reels)" ||
          it.ratio.startsWith("1080 × 1920");
        return {
          ...it,
          ratio: isVidDefault ? "1200 × 1200 (Ảnh đơn vuông 1:1)" : it.ratio,
        };
      })
    );
  }

  function switchVideoOrderKind(nextKind: VideoOrderKind) {
    setVideoOrderKind(nextKind);
    setMediaBriefItems((prev) =>
      prev.map((it) => ({
        ...it,
        videoKind: nextKind,
        shootScript:
          nextKind === "SHOOT_AND_EDIT"
            ? it.shootScript ?? createDefaultShootScript()
            : it.shootScript,
        editScript:
          nextKind === "EDIT_ONLY"
            ? it.editScript ?? createDefaultEditScript()
            : it.editScript,
      }))
    );
  }

  function switchOrderMode(nextMode: "MEDIA" | "TASK" | "ADHOC") {
    setOrderMode(nextMode);
    if (nextMode === "MEDIA") {
      if (taskType !== "MEDIA_IMAGE" && taskType !== "MEDIA_VIDEO") {
        setTaskType("MEDIA_IMAGE");
      }
      const nextDue =
        !dueAt || dueAt === getPresetDateTimeLocal(0, 17, 30)
          ? getPresetDateTimeLocal(2, 17, 30)
          : dueAt;
      setDueAt(nextDue);
      setTimingWarning(computeTimingWarning(nextDue, isOutsideDepartment, false));
      if (assigneeIds.length === 1 && assigneeIds[0] === currentUserId) {
        setAssigneeIds([]);
      }
    } else if (nextMode === "ADHOC") {
      setProjectId("");
      setTaskType("OTHER");
      setIsOutsideDepartment(false);
      setTimingWarning(null);
      if (assigneeIds.length === 0 && defaultAssigneeId) {
        setAssigneeIds([defaultAssigneeId]);
      }
    } else {
      const nextType =
        taskType === "MEDIA_IMAGE" ||
        taskType === "MEDIA_VIDEO" ||
        taskType === "OTHER"
          ? "CONTENT_SOCIAL"
          : taskType;
      setTaskType(nextType);
      if (
        !platform ||
        platform === "Việc ngoài / Sự kiện" ||
        ADHOC_TASK_CATEGORY_PRESETS.some((p) => p.label === platform)
      ) {
        setPlatform("Fanpage");
      }
      setTimingWarning(computeTimingWarning(dueAt, isOutsideDepartment, false));
      if (assigneeIds.length === 0 && defaultAssigneeId) {
        setAssigneeIds([defaultAssigneeId]);
      }
    }
  }

  if (!open) return null;

  function applyDueAt(val: string) {
    setDueAt(val);
    setTimingWarning(
      computeTimingWarning(val, isOutsideDepartment, skipTimingRuleForCurrent)
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const effectiveIsOutsideDepartment = isAdhocMode ? false : isOutsideDepartment;
    if (!effectiveIsOutsideDepartment && assigneeIds.length === 0) {
      setError("Vui lòng chọn ít nhất 1 người thực hiện.");
      return;
    }
    if (
      effectiveIsOutsideDepartment &&
      !externalSenderName.trim() &&
      !externalDepartment.trim()
    ) {
      setError("Vui lòng nhập tên người yêu cầu hoặc phòng ban đặt đơn.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const effectiveTaskType: TaskType = isAdhocMode ? "OTHER" : taskType;
      const effectiveIsMediaOrder = isAdhocMode ? false : isMediaOrder;
      const effectiveIsTrackingOnly =
        !effectiveIsMediaOrder && !effectiveIsOutsideDepartment;
      const effectivePlatform = isAdhocMode
        ? adhocCategory.trim() || "Việc ngoài / Sự kiện"
        : effectiveIsMediaOrder
          ? publishChannel.trim().toLowerCase().includes("tiktok") ||
            publishChannel.trim().startsWith("@")
            ? "TikTok"
            : platform || "Fanpage"
          : platform;
      const effectiveQuantity = isAdhocMode
        ? 1
        : effectiveIsMediaOrder
          ? Math.max(1, mediaBriefItems.length)
          : quantity;
      const effectiveDescription = effectiveIsMediaOrder
        ? description.trim() ||
          buildMediaBriefSummaryText(mediaBriefItems, isVideoBrief)
        : description;

      let effectiveTitle = title.trim();
      if (effectiveIsMediaOrder && isVideoBrief && !effectiveTitle) {
        const firstVideo = mediaBriefItems[0];
        const derivedFromScript =
          firstVideo?.videoKind === "EDIT_ONLY"
            ? firstVideo.editScript?.thumbnailTitle?.trim() ||
              firstVideo.editScript?.scenes
                .find((s) => s.voiceOrCutNote.trim())
                ?.voiceOrCutNote.trim()
                .split("\n")[0]
                ?.slice(0, 80)
            : firstVideo?.shootScript?.scriptTitle?.trim() ||
              firstVideo?.shootScript?.rows
                .find((r) => r.dialogue.trim() || r.textOnScreen.trim())
                ?.dialogue.trim()
                .slice(0, 80);
        const kindPrefix =
          videoOrderKind === "EDIT_ONLY" ? "Dựng Video" : "Quay & Dựng";
        effectiveTitle =
          derivedFromScript ||
          `${kindPrefix} — ${activeProject?.name || "Media"} (${todayFormatted})`;
      }

      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: activeProjectId || null,
          title: effectiveTitle,
          taskType: effectiveTaskType,
          platform: effectivePlatform,
          publishChannel: publishChannel.trim() || null,
          assigneeIds,
          assigneeId: assigneeIds[0] || null,
          priority,
          quantity: effectiveQuantity,
          isMediaOrder: effectiveIsMediaOrder,
          isTrackingOnly: effectiveIsTrackingOnly,
          isOutsideDepartment: effectiveIsOutsideDepartment,
          externalSenderName: effectiveIsOutsideDepartment
            ? externalSenderName.trim() || null
            : null,
          externalDepartment: effectiveIsOutsideDepartment
            ? externalDepartment.trim() || null
            : null,
          externalContact: effectiveIsOutsideDepartment
            ? externalContact.trim() || null
            : null,
          dueAt: parseVnDateTimeLocalToIso(dueAt),
          scheduledPublishAt: isAdhocMode
            ? null
            : parseVnDateTimeLocalToIso(scheduledPublishAt),
          proposedBriefDueAt: isAdhocMode
            ? null
            : parseVnDateTimeLocalToIso(proposedBriefDueAt),
          proposedPublishAt: isAdhocMode
            ? null
            : parseVnDateTimeLocalToIso(proposedPublishAt),
          contentPillar: isAdhocMode ? null : contentPillar || null,
          campaignWeek:
            isAdhocMode || !campaignWeek ? null : Number(campaignWeek),
          fbPostLayout: isAdhocMode ? "SINGLE_SQUARE" : fbPostLayout,
          description: effectiveDescription,
          caption: isAdhocMode ? "" : caption,
          briefLinkUrl,
          initialAssets:
            !isAdhocMode && draftDemoItems.length > 0
              ? draftDemoItems.map((item, idx) => ({
                  kind: effectiveIsMediaOrder ? "BRIEF_REF" : "DEMO",
                  label:
                    item.label?.trim() ||
                    (effectiveIsMediaOrder
                      ? `Ảnh mẫu / Demo người order #${idx + 1}`
                      : item.url.startsWith("data:image/")
                        ? `Ảnh demo bài viết #${idx + 1}`
                        : "Ảnh / Thành phẩm bài viết"),
                  url: item.url,
                  sortOrder: idx,
                }))
              : undefined,
          parentTaskId: isAdhocMode ? null : defaultParentTaskId || null,
          mediaBriefItemsJson: effectiveIsMediaOrder
            ? mediaBriefItems
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tạo đầu việc.");
        setSubmitting(false);
        return;
      }

      onCreated(data.task);
      window.dispatchEvent(new CustomEvent("reviews-count-updated"));
      showToast(`Đã tạo ${data.task.code}: ${data.task.title}`);
      setTitle("");
      setPublishChannel("");
      setDescription("");
      setCaption("");
      setBriefLinkUrl("");
      setDraftDemoItems([]);
      setQuantity(1);
      setMediaBriefItems([
        createEmptyMediaBriefItem(
          isVideoBrief,
          undefined,
          undefined,
          isVideoBrief ? videoOrderKind : undefined
        ),
      ]);
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4">
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full clay-modal rounded-[28px] max-h-[94vh] flex flex-col overflow-hidden transition-all ${
          isMediaOrder && isVideoBrief ? "max-w-6xl" : "max-w-4xl"
        }`}
      >
        <div className="px-5 py-4 clay-modal-header flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base sm:text-lg font-black text-slate-900">
              {isMediaOrder
                ? isVideoBrief
                  ? "Tạo Brief Video (Order)"
                  : "Tạo Brief Ảnh (Order)"
                : isAdhocMode
                  ? "Giao việc ngoài dự án / Sự kiện"
                  : "Giao việc / Tạo Task mới"}
            </h2>
            {isMediaOrder && (
              <span className="rounded-full bg-white/90 border border-white px-2.5 py-0.5 text-[11px] font-bold text-blue-700 shadow-sm">
                Ngày order: {todayFormatted}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/80 hover:bg-white text-slate-500 hover:text-slate-800 shadow-sm cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {defaultParentLabel && (
            <div className="clay-kpi-sky rounded-2xl px-3.5 py-2.5 text-xs text-blue-950 font-semibold space-y-1">
              <div className="flex items-center gap-2">
                <span>🔗</span>
                <span className="truncate">
                  Liên kết 2 chiều với công việc gốc: <strong>{defaultParentLabel}</strong> (Media nộp bài sẽ gửi về cho bạn check vòng 1 trước khi gửi Leader duyệt cuối)
                </span>
              </div>
              {defaultParentAssetsCount > 0 && (
                <div className="text-[11px] text-emerald-800 font-bold pl-6">
                  🖼️ Bài viết gốc đã có sẵn {defaultParentAssetsCount} ảnh demo / tư liệu — nhân sự Media sẽ tự động nhìn thấy ngay khi mở đơn này!
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="clay-kpi-peach rounded-2xl px-3.5 py-2.5 text-xs font-bold text-rose-700">
              {error}
            </div>
          )}

          {/* Chế độ: Giao việc chuyên môn | Việc ngoài / Sự kiện | Order Media */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 rounded-2xl bg-[#EEF4FC] p-1.5 shadow-[inset_0_2px_4px_rgba(15,23,42,0.05)]">
            <button
              type="button"
              data-testid="create-mode-task"
              onClick={() => switchOrderMode("TASK")}
              className={`rounded-xl px-3 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                orderMode === "TASK"
                  ? "clay-nav-active"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0" />
              <span>Giao việc / Tạo Task</span>
            </button>
            <button
              type="button"
              data-testid="create-mode-adhoc"
              onClick={() => switchOrderMode("ADHOC")}
              className={`rounded-xl px-3 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                orderMode === "ADHOC"
                  ? "bg-gradient-to-r from-amber-50 to-orange-50 text-amber-900 border border-amber-200/90 shadow-xs"
                  : "text-slate-600 hover:text-amber-800"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              <span>Việc ngoài / Sự kiện</span>
            </button>
            <button
              type="button"
              data-testid="create-mode-media"
              onClick={() => switchOrderMode("MEDIA")}
              className={`rounded-xl px-3 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                orderMode === "MEDIA"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>Order (Ảnh / Video)</span>
            </button>
          </div>

          {orderMode === "MEDIA" ? (
            <CreateTaskMediaHeaderFields
              projects={projects}
              activeProjectId={activeProjectId}
              taskType={taskType}
              videoOrderKind={videoOrderKind}
              onChangeProjectId={setProjectId}
              onSwitchMediaKind={switchMediaKind}
              onSwitchVideoOrderKind={switchVideoOrderKind}
            />
          ) : orderMode === "ADHOC" ? (
            <div className="space-y-3">
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed">
                <span className="font-extrabold">✨ Việc làm thêm ngoài dự án &amp; ngoài tác vụ phòng ban:</span>{" "}
                Dành cho các đầu việc như đi sự kiện, hỗ trợ hội thảo, gặp đối tác, hậu cần, họp/đào tạo... Mặc định <strong>không gắn dự án</strong>, không cần duyệt Content/Media — làm xong có thể tích Hoàn tất ngay.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nhóm việc phát sinh
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ADHOC_TASK_CATEGORY_PRESETS.map((preset) => {
                    const selected = adhocCategory === preset.label;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`adhoc-category-chip-${preset.id}`}
                        onClick={() => setAdhocCategory(preset.label)}
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                          selected
                            ? "border-amber-400 bg-amber-100/90 text-amber-950 shadow-2xs"
                            : "border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:bg-amber-50/50 hover:text-slate-900"
                        }`}
                      >
                        <span>{preset.emoji}</span>
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!isOutsideDepartment && (
                <div
                  data-testid="create-tracking-only-notice"
                  className="rounded-xl border border-sky-200/90 bg-sky-50/75 px-3 py-2 text-[11.5px] text-sky-950 leading-relaxed"
                >
                  <strong className="font-extrabold">📋 Giao việc nhanh:</strong>{" "}
                  Gửi thông báo về thiết bị nhân sự, hiện ngay vào{" "}
                  <strong>Việc của tôi &amp; KPI ngày</strong> — chỉ cần cập nhật{" "}
                  <strong>Chưa làm → Đang làm → Đã làm</strong> (không đẩy vào Duyệt Output).
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dự án <span className="text-slate-400 font-normal">(tùy chọn)</span>
                  </label>
                  <select
                    data-testid="create-task-project-select"
                    value={activeProjectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">— Không thuộc dự án nào —</option>
                    {taskSelectableProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  {isTierScopedMember && taskSelectableProjects.length === 0 && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Cấp 3 tự tạo việc cá nhân không thuộc dự án. Cần đặt Des/Edit cho dự án hãy chọn tab <strong>Order</strong>.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Loại công việc
                  </label>
                  <select
                    value={taskType}
                    onChange={(e) => {
                      const nextType = e.target.value as TaskType;
                      setTaskType(nextType);
                      if (nextType === "OTHER") {
                        if (platform === "Fanpage") {
                          setPlatform("Việc ngoài / Sự kiện");
                        }
                        setTimingWarning(
                          computeTimingWarning(
                            dueAt,
                            isOutsideDepartment,
                            !isOutsideDepartment
                          )
                        );
                      } else {
                        if (platform === "Việc ngoài / Sự kiện") {
                          setPlatform("Fanpage");
                        }
                        setTimingWarning(
                          computeTimingWarning(dueAt, isOutsideDepartment, false)
                        );
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
                  >
                    {NON_MEDIA_TASK_TYPES.map((key) => (
                      <option key={key} value={key}>
                        {TASK_TYPE_META[key]?.label ?? key}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {!(isMediaOrder && isVideoBrief) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isMediaOrder
                  ? "Tiêu đề Brief Ảnh *"
                  : isAdhocMode
                    ? "Tên đầu việc / Sự kiện *"
                    : "Tiêu đề công việc *"}
              </label>
              <input
                type="text"
                required
                data-testid={isAdhocMode ? "adhoc-task-title" : "create-task-title"}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isMediaOrder
                    ? undefined
                    : isAdhocMode
                      ? activeAdhocPreset.titlePlaceholder
                      : "VD: Lên kế hoạch nội dung tuần tới..."
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          {orderMode === "MEDIA" ? (
            <CreateTaskMediaAssigneeRow
              assigneeIds={assigneeIds}
              onChangeAssigneeIds={setAssigneeIds}
              users={users}
              isVideoBrief={isVideoBrief}
              isOutsideDepartment={isOutsideDepartment}
              dueAt={dueAt}
              onChangeDueAt={applyDueAt}
            />
          ) : orderMode === "ADHOC" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giao cho * (chọn 1 hoặc nhiều người)
                  </label>
                  <MultiAssigneePicker
                    users={selectableTaskUsers}
                    value={
                      !canAssignOthersInCurrentMode && currentUserId
                        ? [currentUserId]
                        : assigneeIds
                    }
                    disabled={!canAssignOthersInCurrentMode}
                    onChange={setAssigneeIds}
                    placeholder="-- Chọn người tham gia / thực hiện --"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mức ưu tiên
                  </label>
                  <select
                    data-testid="adhoc-priority-select"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="LOW">Thấp</option>
                    <option value="NORMAL">Bình thường</option>
                    <option value="HIGH">Ưu tiên cao</option>
                    <option value="URGENT">Gấp</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      Địa điểm / Đầu mối liên hệ{" "}
                      <span className="text-slate-400 font-normal">(tùy chọn)</span>
                    </span>
                  </label>
                  <input
                    type="text"
                    data-testid="adhoc-location-input"
                    value={publishChannel}
                    onChange={(e) => setPublishChannel(e.target.value)}
                    placeholder={activeAdhocPreset.locationPlaceholder}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Gắn dự án{" "}
                    <span className="text-slate-400 font-normal">(nếu có)</span>
                  </label>
                  <select
                    data-testid="adhoc-project-select"
                    value={activeProjectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">— Không thuộc dự án nào —</option>
                    {taskSelectableProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isOutsideDepartment
                      ? "Giao cho (để trống nếu chờ Leader phân công)"
                      : "Giao cho * (chọn 1 hoặc nhiều người)"}
                  </label>
                  <MultiAssigneePicker
                    users={selectableTaskUsers}
                    value={
                      !canAssignOthersInCurrentMode && currentUserId
                        ? [currentUserId]
                        : assigneeIds
                    }
                    disabled={!canAssignOthersInCurrentMode}
                    onChange={setAssigneeIds}
                    placeholder="-- Chọn người thực hiện --"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                    <PlatformLogo platform={platform} size="xs" />
                    <span>Nền tảng</span>
                  </label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none"
                  >
                    {projectPlatformOptions.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                    {!projectPlatformOptions.includes("Ads Manager") && (
                      <option value="Ads Manager">Ads Manager</option>
                    )}
                    {!projectPlatformOptions.includes("Việc ngoài / Sự kiện") && (
                      <option value="Việc ngoài / Sự kiện">
                        Việc ngoài / Sự kiện
                      </option>
                    )}
                    {!projectPlatformOptions.includes(platform) &&
                      platform !== "Ads Manager" &&
                      platform !== "Việc ngoài / Sự kiện" && (
                        <option value={platform}>{platform}</option>
                      )}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số lượng
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                <PublishChannelInput
                  platform={platform}
                  value={publishChannel}
                  onChange={setPublishChannel}
                  suggestions={channelSuggestions}
                  compact
                />
              </div>
            </>
          )}

          {selectedCapacities.length > 0 && (
            <div className="space-y-1.5">
              {selectedCapacities.map((cap) => (
                <div
                  key={cap.userId}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium flex items-center justify-between ${
                    cap.status === "FULL"
                      ? "bg-rose-50 text-rose-700"
                      : cap.status === "NEAR_LIMIT"
                        ? "bg-amber-50 text-amber-800"
                        : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <span>
                    Công suất {cap.name} ({cap.periodLabel}):{" "}
                    <strong>
                      {cap.limit
                        ? `${cap.used}/${cap.limit} ${cap.unit}`
                        : `${cap.activeTasksCount} việc đang mở`}
                    </strong>
                  </span>
                  <span className="font-bold">
                    {cap.status === "FULL"
                      ? "ĐẦY SLOT"
                      : cap.status === "NEAR_LIMIT"
                        ? "SẮP ĐẦY"
                        : "CÒN TRỐNG"}
                  </span>
                </div>
              ))}
            </div>
          )}

          {orderMode !== "MEDIA" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  {isAdhocMode
                    ? "Thời gian / Deadline hoàn thành"
                    : "Deadline hoàn thành"}
                </label>
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: "Hôm nay 17:30", days: 0, h: 17, m: 30 },
                    { label: "Mai 15:00", days: 1, h: 15, m: 0 },
                    { label: "Sau 2 ngày", days: 2, h: 17, m: 30 },
                    ...(isAdhocMode
                      ? [{ label: "Tuần sau", days: 7, h: 17, m: 30 }]
                      : []),
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        applyDueAt(
                          getPresetDateTimeLocal(preset.days, preset.h, preset.m)
                        )
                      }
                      className="rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-700 px-2 py-0.5 text-[11px] font-medium text-slate-600 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => applyDueAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          {timingWarning && !skipTimingRuleForCurrent && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 flex items-center gap-2 text-xs text-amber-800">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{timingWarning}</span>
            </div>
          )}

          {assigneeLeaveWarnings.length > 0 && (
            <div className="space-y-1.5">
              {assigneeLeaveWarnings.map((lv) => (
                <div
                  key={lv.id}
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 flex items-center gap-2 text-xs text-rose-800 font-medium"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    Lưu ý lịch nghỉ: {lv.user.name} có lịch{" "}
                    <strong>{lv.startDate} → {lv.endDate}</strong>{" "}
                    ({lv.reason || "Đã báo nghỉ/bận"}).
                  </span>
                </div>
              ))}
            </div>
          )}

          {orderMode === "MEDIA" ? (
            <CreateTaskMediaSpecsBlock
              mediaBriefItems={mediaBriefItems}
              onChangeMediaBriefItems={setMediaBriefItems}
              isVideoBrief={isVideoBrief}
              videoOrderKind={videoOrderKind}
              briefLinkUrl={briefLinkUrl}
              onChangeBriefLinkUrl={setBriefLinkUrl}
              description={description}
              onChangeDescription={setDescription}
              draftDemoItems={draftDemoItems}
              onDraftDemoItemsChange={setDraftDemoItems}
            />
          ) : isAdhocMode ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mô tả chi tiết / Yêu cầu cần chuẩn bị
                </label>
                <textarea
                  rows={3}
                  data-testid="adhoc-description-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Lịch trình cụ thể, vật dụng cần mang theo, đầu mối phối hợp hoặc kết quả cần báo lại..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Link lịch trình / Tài liệu / Bản đồ{" "}
                  <span className="text-slate-400 font-normal">(tùy chọn)</span>
                </label>
                <input
                  type="url"
                  data-testid="adhoc-link-input"
                  value={briefLinkUrl}
                  onChange={(e) => setBriefLinkUrl(e.target.value)}
                  placeholder="https://docs.google.com/... hoặc link Google Maps / Drive..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Link Brief / Tư liệu (Google Drive / Canva)
                </label>
                <input
                  type="url"
                  value={briefLinkUrl}
                  onChange={(e) => setBriefLinkUrl(e.target.value)}
                  placeholder="https://drive.google.com/... hoặc https://www.canva.com/..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú / Yêu cầu ngắn
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Thông điệp chính, yêu cầu chi tiết..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {/* Order từ phòng ban khác (Quy tắc D-7 + Thông tin người yêu cầu) */}
          {!isAdhocMode && (
          <div
            className={`rounded-xl border p-3 space-y-2.5 transition ${
              isOutsideDepartment
                ? "border-orange-300 bg-orange-50/75"
                : "border-slate-200 bg-slate-50/60"
            }`}
          >
            <label className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  data-testid="create-outside-dept-checkbox"
                  checked={isOutsideDepartment}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsOutsideDepartment(checked);
                    if (checked && !externalDepartment) {
                      setExternalDepartment(EXTERNAL_DEPARTMENT_PRESETS[0]);
                    }
                    setTimingWarning(
                      computeTimingWarning(
                        dueAt,
                        checked,
                        !checked && orderMode === "TASK" && taskType === "OTHER"
                      )
                    );
                  }}
                  className="rounded border-orange-300 text-orange-600 cursor-pointer"
                />
                <Building2 className="w-3.5 h-3.5 text-orange-600" />
                <span>Order từ phòng ban khác (Quy tắc đặt trước 7 ngày)</span>
              </span>
              {isOutsideDepartment && (
                <button
                  type="button"
                  onClick={() => applyDueAt(getCompliantD7DateTimeLocal(17, 30))}
                  className="rounded-lg bg-white border border-orange-200 hover:bg-orange-100 text-orange-800 px-2 py-0.5 text-[11px] font-bold cursor-pointer"
                >
                  Đặt chuẩn D-7
                </button>
              )}
            </label>

            {isOutsideDepartment && (
              <div className="space-y-2.5 pt-1 border-t border-orange-200/80">
                <div className="flex flex-wrap gap-1">
                  {EXTERNAL_DEPARTMENT_PRESETS.map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setExternalDepartment(dept)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold cursor-pointer transition ${
                        externalDepartment === dept
                          ? "border-orange-500 bg-orange-600 text-white"
                          : "border-orange-200 bg-white text-orange-900 hover:bg-orange-100"
                      }`}
                    >
                      {dept}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-orange-950 mb-1">
                      Người yêu cầu *
                    </label>
                    <input
                      type="text"
                      data-testid="create-ext-sender-name"
                      value={externalSenderName}
                      onChange={(e) => setExternalSenderName(e.target.value)}
                      placeholder="VD: Anh Minh, Chị Lan..."
                      className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-orange-950 mb-1">
                      Phòng ban / Bộ phận *
                    </label>
                    <input
                      type="text"
                      data-testid="create-ext-department"
                      value={externalDepartment}
                      onChange={(e) => setExternalDepartment(e.target.value)}
                      placeholder="VD: Agency, BD, UNI, MCN, HR/KT"
                      className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-orange-950 mb-1">
                      SĐT / Zalo / Email liên hệ
                    </label>
                    <input
                      type="text"
                      data-testid="create-ext-contact"
                      value={externalContact}
                      onChange={(e) => setExternalContact(e.target.value)}
                      placeholder="VD: 0912345678 / Zalo..."
                      className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>

                {assigneeIds.length === 0 && (
                  <p className="text-[11px] text-orange-800">
                    💡 Chưa chọn người thực hiện — đơn sẽ tự vào trạng thái{" "}
                    <strong>Duyệt Brief</strong> chờ Leader tiếp nhận &amp; phân công.
                  </p>
                )}
              </div>
            )}
          </div>
          )}

          {/* Tùy chọn nâng cao thu gọn (chỉ hiện cho Order Media / Đơn ngoài team — phiếu giao việc không soạn Caption ở đây) */}
          {(orderMode === "MEDIA" || isOutsideDepartment) && (
          <CreateTaskAdvancedSection
            showAdvanced={showAdvanced}
            onToggleAdvanced={() => setShowAdvanced((v) => !v)}
            contentPillar={contentPillar}
            onChangeContentPillar={setContentPillar}
            projectPillars={projectPillars}
            campaignWeek={campaignWeek}
            onChangeCampaignWeek={setCampaignWeek}
            campaignWeeksTotal={activeProject?.campaignWeeks || 4}
            proposedPublishAt={proposedPublishAt}
            onChangeProposedPublishAt={setProposedPublishAt}
            fbPostLayout={fbPostLayout}
            onChangeFbPostLayout={setFbPostLayout}
            scheduledPublishAt={scheduledPublishAt}
            onChangeScheduledPublishAt={setScheduledPublishAt}
            priority={priority}
            onChangePriority={setPriority}
            caption={caption}
            onChangeCaption={setCaption}
            platform={platform}
            publishChannel={publishChannel}
            projectName={activeProject?.name}
            projectColor={activeProject?.color}
            briefLinkUrl={briefLinkUrl}
            draftDemoItems={draftDemoItems}
            onDraftDemoItemsChange={setDraftDemoItems}
            title={title}
          />
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              data-testid="create-task-submit-btn"
              disabled={submitting}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting
                ? "Đang tạo..."
                : isAdhocMode
                  ? "Giao việc ngoài / Sự kiện"
                  : "Tạo & Giao việc"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
