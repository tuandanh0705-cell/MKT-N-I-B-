"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BellRing,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardList,
  CopyPlus,
  ExternalLink,
  History,
  ImagePlus,
  Info,
  Link2,
  MessageSquare,
  Pencil,
  PenLine,
  Pin,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { CreateTaskModal } from "@/components/create-task-modal";
import {
  AssetPreviewGallery,
  compressImageFileForUpload,
  type GalleryAssetItem,
} from "@/components/asset-preview-gallery";
import { ConfirmDeleteModal } from "@/components/confirm-delete-modal";
import { ImageBriefItemViewer } from "@/components/image-brief-item-viewer";
import { MediaBriefItemsEditor } from "@/components/media-brief-items-editor";
import { VideoScriptBriefViewer } from "@/components/video-script-brief-viewer";
import { PirateAvatar } from "@/components/pirate-art";
import { PlatformLogo } from "@/components/platform-logo";
import { TaskAssigneesBadges } from "@/components/task-assignees-badges";
import { getTaskAssigneeIds, getTaskAssignees } from "@/lib/task-assignees";
import {
  TaskPriorityBadge,
  TaskStatusBadge,
  TaskTypeBadge,
} from "@/components/status-badge";
import { TaskDrawerEditForm } from "@/components/task-drawer-edit-form";
import { TaskDrawerExternalCard } from "@/components/task-drawer-external-card";
import { TaskDrawerQcTab } from "@/components/task-drawer-qc-tab";
import { TaskDrawerSubtasksLog } from "@/components/task-drawer-subtasks-log";
import { TaskFeedbackChat } from "@/components/task-feedback-chat";
import { useToast } from "@/components/toast-provider";
import { useGeminiQcRunner } from "@/hooks/use-gemini-qc";
import {
  buildTaskAppUrl,
  isMediaProductionUser,
  isNoProjectSlug,
  isTaskOverdue,
  taskRequiresLeaderApproval,
} from "@/lib/constants";
import { formatVnDateTime, getVnDateString } from "@/lib/dates";
import type { GeminiConfigInfo } from "@/lib/gemini-shared";
import {
  createEmptyMediaBriefItem,
  normalizeMediaBriefItems,
  type MediaBriefItem,
} from "@/lib/media-brief";
import { getPlatformChannelMeta } from "@/lib/platform-meta";
import { splitMediaOrderAssets } from "@/lib/output-helpers";
import { getQcCriteriaForTaskType } from "@/lib/qc-standards";
import { normalizeSubtasks } from "@/lib/subtasks";
import { normalizeTikTokEpisodeMeta } from "@/lib/tiktok-plan";
import {
  canUserReviewRound1,
  getSubmitReviewButtonLabel,
} from "@/lib/workflow";
import type { SimpleProject, SimpleUser, TaskItem } from "@/types/crm";
import type { UserRole } from "@/generated/prisma/client";

export type DrawerTab = "OVERVIEW" | "CHAT" | "OUTPUT_QC" | "SUBTASKS_LOG";

// Bộ nhớ đệm nhẹ 5 phút cho danh mục tĩnh (users, projects, aiConfig, currentUserId) để mở TaskDrawer chỉ cần 1 request thay vì 5
const DRAWER_CACHE_TTL_MS = 5 * 60_000;
interface DrawerStaticCache {
  fetchedAt: number;
  users: SimpleUser[];
  projects: SimpleProject[];
  aiConfig?: GeminiConfigInfo;
  meId?: string;
  meLeadProjectIds?: string[];
}
let drawerStaticCache: DrawerStaticCache | null = null;
let drawerStaticPromise: Promise<DrawerStaticCache> | null = null;

function loadDrawerStaticLookups(
  hasKnownUserId: boolean,
  needsLeadProjects: boolean
): Promise<DrawerStaticCache> {
  const now = Date.now();
  if (
    drawerStaticCache &&
    now - drawerStaticCache.fetchedAt < DRAWER_CACHE_TTL_MS &&
    (hasKnownUserId || Boolean(drawerStaticCache.meId)) &&
    (!needsLeadProjects || Array.isArray(drawerStaticCache.meLeadProjectIds))
  ) {
    return Promise.resolve(drawerStaticCache);
  }
  if (drawerStaticPromise) return drawerStaticPromise;
  const shouldFetchMe =
    !hasKnownUserId ||
    (needsLeadProjects && !Array.isArray(drawerStaticCache?.meLeadProjectIds));
  const inflight: Promise<DrawerStaticCache> = Promise.all([
    fetch("/api/users")
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .catch(() => ({ users: [] })),
    fetch("/api/projects?light=1")
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .catch(() => ({ projects: [] })),
    fetch("/api/outputs/ai-settings")
      .then((r) => (r.ok ? r.json() : undefined))
      .catch(() => undefined),
    shouldFetchMe
      ? fetch("/api/auth/me")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ])
    .then(([usersData, projectsData, loadedAi, meData]): DrawerStaticCache => {
      const next: DrawerStaticCache = {
        fetchedAt: Date.now(),
        users: (usersData?.users || []) as SimpleUser[],
        projects: (projectsData?.projects || []) as SimpleProject[],
        aiConfig: loadedAi as GeminiConfigInfo | undefined,
        meId: meData?.user?.id ? String(meData.user.id) : drawerStaticCache?.meId,
        meLeadProjectIds: Array.isArray(meData?.user?.leadProjectIds)
          ? (meData.user.leadProjectIds as string[])
          : drawerStaticCache?.meLeadProjectIds,
      };
      drawerStaticCache = next;
      return next;
    })
    .finally(() => {
      drawerStaticPromise = null;
    });
  drawerStaticPromise = inflight;
  return inflight;
}

interface TaskDrawerProps {
  taskId: string | null;
  currentUserId?: string;
  currentUserRole: UserRole;
  currentUserScope?: string;
  centeredModal?: boolean;
  initialTab?: DrawerTab;
  onClose: () => void;
  onUpdated: (task: TaskItem) => void;
  onDeleted?: (taskId: string) => void;
  onDuplicated?: (task: TaskItem) => void;
}

export function TaskDrawer(props: TaskDrawerProps) {
  const [childNav, setChildNav] = useState<{
    rootTaskId: string;
    taskId: string;
    backLabel: string;
  } | null>(null);

  if (!props.taskId) return null;

  const activeNav =
    childNav && childNav.rootTaskId === props.taskId ? childNav : null;
  const effectiveTaskId = activeNav ? activeNav.taskId : props.taskId;

  return (
    <TaskDrawerInner
      key={`${effectiveTaskId}-${activeNav ? "CHILD" : (props.initialTab ?? "OVERVIEW")}`}
      {...props}
      taskId={effectiveTaskId}
      backLabel={activeNav?.backLabel ?? null}
      onBackToParent={activeNav ? () => setChildNav(null) : undefined}
      onOpenRelatedTask={(nextTaskId, backLabel) => {
        if (!props.taskId) return;
        setChildNav({
          rootTaskId: props.taskId,
          taskId: nextTaskId,
          backLabel,
        });
      }}
    />
  );
}

function TaskDrawerInner({
  taskId,
  currentUserId,
  currentUserRole,
  currentUserScope,
  centeredModal = true,
  initialTab,
  backLabel,
  onBackToParent,
  onOpenRelatedTask,
  onClose,
  onUpdated,
  onDeleted,
  onDuplicated,
}: Omit<TaskDrawerProps, "taskId"> & {
  taskId: string;
  backLabel?: string | null;
  onBackToParent?: () => void;
  onOpenRelatedTask?: (nextTaskId: string, backLabel: string) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [task, setTask] = useState<TaskItem | null>(null);
  const [resolvedUserId, setResolvedUserId] = useState<string>(
    currentUserId || ""
  );
  const [leadProjectIds, setLeadProjectIds] = useState<string[]>([]);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [projects, setProjects] = useState<SimpleProject[]>([]);
  const [aiConfig, setAiConfig] = useState<GeminiConfigInfo | undefined>(
    undefined
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DrawerTab>(
    initialTab ?? "OVERVIEW"
  );
  const [editMode, setEditMode] = useState(false);

  const [mediaBriefDraft, setMediaBriefDraft] = useState<MediaBriefItem[]>([]);
  const [editingMediaBrief, setEditingMediaBrief] = useState(false);
  const [uploadingRefImg, setUploadingRefImg] = useState(false);

  const [showRevisionPanel, setShowRevisionPanel] = useState(false);
  const [showQcReference, setShowQcReference] = useState(false);
  const [selectedQcFlags, setSelectedQcFlags] = useState<string[]>([]);
  const [feedbackText, setFeedbackText] = useState("");
  const [handoverNote, setHandoverNote] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [orderMediaOpen, setOrderMediaOpen] = useState(false);

  const {
    aiCheckingTaskId,
    aiErrorsByTaskId,
    getAiResultForTask,
    runAiCheckForTask,
  } = useGeminiQcRunner({
    showToast,
    onResultSaved: (_id, result) => {
      setTask((prev) => {
        if (!prev) return prev;
        const nextTask: TaskItem = {
          ...prev,
          lastAiQcJson: result,
          lastAiQcAt: result.meta.checkedAt,
        };
        onUpdated(nextTask);
        return nextTask;
      });
    },
  });

  function syncDrafts(t: TaskItem) {
    const existingBriefItems = normalizeMediaBriefItems(t.mediaBriefItemsJson);
    setMediaBriefDraft(
      existingBriefItems.length > 0
        ? existingBriefItems
        : [createEmptyMediaBriefItem(t.taskType === "MEDIA_VIDEO")]
    );
    const prevFlags = Array.isArray(t.qcChecklistJson)
      ? (t.qcChecklistJson as string[])
      : [];
    setSelectedQcFlags(prevFlags);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/tasks/${taskId}`).then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Không tải được chi tiết");
        return data.task as TaskItem;
      }),
      loadDrawerStaticLookups(
        Boolean(currentUserId),
        currentUserRole !== "LEADER"
      ),
    ])
      .then(([loadedTask, staticData]) => {
        if (!active) return;
        setTask(loadedTask);
        syncDrafts(loadedTask);
        setUsers(staticData.users);
        setProjects(staticData.projects);
        if (staticData.aiConfig) setAiConfig(staticData.aiConfig);
        if (!currentUserId && staticData.meId) {
          setResolvedUserId(staticData.meId);
        }
        if (Array.isArray(staticData.meLeadProjectIds)) {
          setLeadProjectIds(staticData.meLeadProjectIds);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Lỗi tải dữ liệu");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskId, currentUserId, currentUserRole]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !confirmDeleteOpen) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDeleteOpen, onClose]);

  const qcCriteria = task ? getQcCriteriaForTaskType(task.taskType) : [];
  const overdue = task ? isTaskOverdue(task) : false;
  const savedAiResult = task ? getAiResultForTask(task) : null;
  const effectiveUserId = currentUserId || resolvedUserId;
  const submitReviewMeta = task
    ? getSubmitReviewButtonLabel(task, effectiveUserId, currentUserRole)
    : null;
  const canRound1Check = Boolean(
    task &&
      currentUserRole !== "LEADER" &&
      effectiveUserId &&
      task.status === "REQUESTER_REVIEW" &&
      canUserReviewRound1(task, {
        id: effectiveUserId,
        role: currentUserRole,
      })
  );
  const canOpenRevisionPanel =
    currentUserRole === "LEADER" || canRound1Check;

  async function runPatch(
    payload: Record<string, unknown>,
    successToast?: string
  ): Promise<boolean> {
    if (!task) return false;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Cập nhật thất bại.";
        setError(msg);
        showToast(msg, "error");
        return false;
      } else {
        setTask(data.task);
        syncDrafts(data.task);
        onUpdated(data.task);
        window.dispatchEvent(new CustomEvent("reviews-count-updated"));
        if (
          payload.action === "REQUESTER_ESCALATE_TO_LEADER" &&
          task.parentTaskId
        ) {
          router.refresh();
        }
        if (successToast) showToast(successToast);
        return true;
      }
    } catch {
      setError("Lỗi kết nối máy chủ.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSendUrgentReminder() {
    if (!task) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/remind`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không gửi được nhắc nhở.", "error");
      } else {
        showToast(
          data.emailSent
            ? "Đã gửi thông báo & Email nhắc việc cho nhân sự."
            : "Đã gửi thông báo nhắc việc trong hệ thống."
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicateTask() {
    if (!task) return;
    setSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: isNoProjectSlug(task.project.slug) ? null : task.project.id,
          title: `${task.title} (Bản sao)`,
          taskType: task.taskType,
          platform: task.platform,
          publishChannel: task.publishChannel || null,
          assigneeIds: getTaskAssigneeIds(task),
          assigneeId: task.assignee?.id || null,
          priority: task.priority,
          quantity: task.quantity,
          isMediaOrder: task.isMediaOrder,
          isTrackingOnly: Boolean(task.isTrackingOnly),
          description: task.description,
          caption: task.caption,
          contentAngle: task.contentAngle || null,
          contentPillar: task.contentPillar || null,
          postFormat: task.postFormat || null,
          fbPostLayout: task.fbPostLayout || null,
          productLink: task.productLink || null,
          tiktokMetaJson: task.tiktokMetaJson ?? undefined,
          mediaBriefItemsJson: task.mediaBriefItemsJson,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Đã nhân bản thành ${data.task.code}.`);
        onDuplicated?.(data.task);
      } else {
        showToast(data.error || "Không nhân bản được.", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteTask() {
    if (!task) return;
    setSaving(true);
    const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
    setSaving(false);
    setConfirmDeleteOpen(false);
    if (res.ok) {
      showToast(
        `Đã chuyển ${task.code} vào Thùng rác (có thể khôi phục trong 30 ngày).`,
        "info"
      );
      onDeleted?.(task.id);
      window.dispatchEvent(new CustomEvent("reviews-count-updated"));
      onClose();
    } else {
      showToast("Không thể xóa công việc này.", "error");
    }
  }

  async function handleUploadOrderRefImages(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingRefImg(true);
    try {
      const selected = Array.from(files).slice(0, 6);
      const encoded: Array<{
        kind: "BRIEF_REF";
        label: string;
        url: string;
      }> = [];
      for (const file of selected) {
        if (!file.type.startsWith("image/")) continue;
        const dataUrl = await compressImageFileForUpload(file);
        encoded.push({
          kind: "BRIEF_REF",
          label:
            file.name.replace(/\.[^.]+$/, "").slice(0, 80) ||
            "Ảnh mẫu / Demo người order",
          url: dataUrl,
        });
      }
      if (encoded.length === 0) {
        showToast("Vui lòng chọn tệp ảnh hợp lệ (PNG/JPG/WEBP).", "error");
        return;
      }
      await runPatch(
        { newAssets: encoded },
        `Đã đính kèm ${encoded.length} ảnh mẫu / Demo vào Brief!`
      );
    } catch {
      showToast("Không tải được ảnh lên. Vui lòng thử ảnh khác.", "error");
    } finally {
      setUploadingRefImg(false);
    }
  }

  function toggleQcFlag(code: string) {
    setSelectedQcFlags((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  const subtasksList = task ? normalizeSubtasks(task.subtasksJson) : [];
  const parentFeedbackComments = task?.parentTask?.comments
    ? [...task.parentTask.comments].sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      )
    : [];
  const commentCount = task
    ? (task.comments?.length ?? task._count?.comments ?? 0) +
      parentFeedbackComments.length
    : 0;
  const latestFeedbackEntry = (() => {
    if (!task) return null;
    const own = (task.comments ?? []).map((c) => ({
      ...c,
      fromParentCode: undefined as string | undefined,
    }));
    const fromParent = parentFeedbackComments.map((c) => ({
      ...c,
      fromParentCode: task.parentTask?.code,
    }));
    const merged = [...own, ...fromParent].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (merged.length === 0) return null;
    if (task.status === "REVISION_NEEDED") {
      return merged.find((c) => c.author?.role === "LEADER") ?? merged[0];
    }
    return merged[0];
  })();
  const isMediaProduction = isMediaProductionUser(
    currentUserRole,
    currentUserScope
  );
  const isMediaBriefTask = Boolean(
    task &&
      (task.isMediaOrder ||
        task.taskType === "MEDIA_IMAGE" ||
        task.taskType === "MEDIA_VIDEO")
  );
  const isTrackingOnlyTask = Boolean(task?.isTrackingOnly && !isMediaBriefTask);
  const effectiveTab =
    isTrackingOnlyTask && activeTab === "OUTPUT_QC" ? "OVERVIEW" : activeTab;
  const childMediaOrders = (task?.childTasks ?? []).filter(
    (c) =>
      c.isMediaOrder ||
      c.taskType === "MEDIA_IMAGE" ||
      c.taskType === "MEDIA_VIDEO"
  );
  const childContentPosts = (task?.childTasks ?? []).filter(
    (c) =>
      !c.isMediaOrder &&
      c.taskType !== "MEDIA_IMAGE" &&
      c.taskType !== "MEDIA_VIDEO"
  );
  const approvedChildContentCount = childContentPosts.filter(
    (c) =>
      c.status === "APPROVED_FINAL" ||
      c.status === "PUBLISHED" ||
      c.status === "DONE"
  ).length;
  const useCenteredPopup = Boolean(
    centeredModal || isMediaProduction || isMediaBriefTask
  );
  const linkOnlyOutput =
    isMediaProduction || (currentUserRole !== "LEADER" && isMediaBriefTask);

  const mediaAssetSplit = task ? splitMediaOrderAssets(task) : null;
  const orderReferenceGallery: GalleryAssetItem[] =
    task && mediaAssetSplit
      ? [
          ...mediaAssetSplit.orderReferenceAssets.map((a) => ({
            id: a.id,
            kind: a.kind,
            label: a.label,
            url: a.url,
            sourceTag:
              a.kind === "DEMO" ? "Demo người order" : "Người order gửi",
            uploaderName: a.createdBy?.name,
            removable: true,
          })),
          ...mediaAssetSplit.parentReferenceAssets.map((a) => ({
            id: `parent-${a.id}`,
            kind: a.kind,
            label: a.label,
            url: a.url,
            sourceTag: task.parentTask
              ? `Từ bài gốc [${task.parentTask.code}]`
              : "Từ bài gốc",
            uploaderName: a.createdBy?.name,
            removable: false,
          })),
        ]
      : [];
  const outputTabCount = task
    ? isMediaBriefTask && mediaAssetSplit
      ? mediaAssetSplit.mediaDeliverableAssets.length
      : task.assets.length
    : 0;

  return (
    <div
      className={
        useCenteredPopup
          ? "fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-5"
          : "fixed inset-0 z-50 flex justify-end"
      }
    >
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />
      <div
        className={
          useCenteredPopup
            ? "relative z-10 w-full max-w-6xl h-[95dvh] sm:h-[92vh] clay-modal rounded-[28px] flex flex-col overflow-hidden"
            : "relative z-10 w-full max-w-2xl clay-drawer sm:rounded-l-[28px] h-full flex flex-col overflow-hidden"
        }
      >
        {/* Top Bar Sunny Clay */}
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 clay-modal-header flex items-center justify-between gap-2">
          {task ? (
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {onBackToParent && (
                <button
                  type="button"
                  data-testid="drawer-back-parent-btn"
                  onClick={onBackToParent}
                  className="inline-flex items-center gap-1 rounded-full bg-white/95 hover:bg-white text-blue-700 border border-blue-200 px-2.5 py-0.5 text-xs font-extrabold shadow-sm cursor-pointer transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{backLabel || "Về task gốc"}</span>
                </button>
              )}
              <span className="font-mono text-xs font-extrabold bg-white/90 text-blue-800 border border-white px-2.5 py-0.5 rounded-full shadow-sm">
                {task.code}
              </span>
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white truncate max-w-[160px] shadow-sm"
                style={{ backgroundColor: task.project.color }}
              >
                {task.project.name}
              </span>
              <TaskStatusBadge
                status={task.status}
                isTrackingOnly={isTrackingOnlyTask}
                mediaMode={isMediaProduction}
              />
              {isTrackingOnlyTask && (
                <span
                  data-testid="drawer-tracking-badge"
                  className="rounded-full bg-sky-100 border border-sky-200 text-sky-900 px-2 py-0.5 text-[11px] font-extrabold shadow-2xs"
                >
                  📋 Giao việc
                </span>
              )}
              {overdue && (
                <span className="rounded-full bg-rose-500 text-white px-2.5 py-0.5 text-[11px] font-black shadow-sm">
                  QUÁ HẠN
                </span>
              )}
            </div>
          ) : (
            <span className="text-sm font-bold text-slate-500">
              Đang tải chi tiết...
            </span>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {task && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("OVERVIEW");
                    setEditMode((v) => !v);
                  }}
                  title="Chỉnh sửa thông tin công việc"
                  className={`p-2 rounded-full cursor-pointer transition ${
                    editMode
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-white/75 text-slate-600 hover:bg-white shadow-sm"
                  }`}
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateTask}
                  disabled={saving}
                  title="Nhân bản thẻ việc này"
                  className="p-2 rounded-full bg-white/75 text-slate-600 hover:bg-white shadow-sm cursor-pointer transition"
                >
                  <CopyPlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  disabled={saving}
                  title="Xóa công việc (chuyển vào Thùng rác)"
                  className="p-2 rounded-full bg-white/75 text-slate-500 hover:text-rose-600 hover:bg-white shadow-sm cursor-pointer transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            {task &&
              currentUserRole === "LEADER" &&
              getTaskAssignees(task).length > 0 && (
              <button
                type="button"
                onClick={handleSendUrgentReminder}
                disabled={saving}
                title="Gửi thông báo & Email nhắc việc ngay"
                className="p-2 rounded-full bg-white/75 text-amber-600 hover:bg-white shadow-sm cursor-pointer transition"
              >
                <BellRing className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/85 text-slate-600 hover:bg-white hover:text-slate-900 shadow-sm cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4-Tab Strip — Clay Pill Track */}
        {task && !loading && (
          <div className="px-3 sm:px-5 py-2.5 border-b border-blue-100/80 bg-[#EEF5FF]/85 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab("OVERVIEW")}
              className={`rounded-2xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                effectiveTab === "OVERVIEW"
                  ? "clay-nav-active"
                  : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              Thông tin &amp; Brief
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("CHAT")}
              className={`rounded-2xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                effectiveTab === "CHAT"
                  ? "clay-nav-active"
                  : commentCount > 0
                    ? "bg-amber-100/90 text-amber-950 hover:bg-amber-200/80"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat &amp; Feedback
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  effectiveTab === "CHAT"
                    ? "bg-blue-600 text-white"
                    : commentCount > 0
                      ? "bg-amber-500 text-white"
                      : "bg-slate-200 text-slate-600"
                }`}
              >
                {commentCount}
              </span>
            </button>

            {!isTrackingOnlyTask && (
              <button
                type="button"
                data-testid="drawer-output-qc-tab"
                onClick={() => setActiveTab("OUTPUT_QC")}
                className={`rounded-2xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                  effectiveTab === "OUTPUT_QC"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                {linkOnlyOutput ? (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    Link Output ({outputTabCount})
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Output &amp; AI Check ({outputTabCount})
                    {savedAiResult && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-600 text-white px-1.5 py-0.5 text-[10px]">
                        <Bot className="w-2.5 h-2.5" />
                        {savedAiResult.result.score}đ
                      </span>
                    )}
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab("SUBTASKS_LOG")}
              className={`rounded-2xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                effectiveTab === "SUBTASKS_LOG"
                  ? "clay-nav-active"
                  : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Subtasks ({subtasksList.filter((s) => s.done).length}/
              {subtasksList.length}) &amp; Lịch sử
            </button>
          </div>
        )}

        {/* Body */}
        <div
          className={`flex-1 overflow-y-auto space-y-4 ${
            useCenteredPopup ? "p-4 sm:p-6" : "p-3.5 sm:p-5"
          }`}
        >
          {!loading && task && task.parentTask && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/75 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 text-indigo-950 truncate">
                <span className="font-bold text-indigo-700">
                  {task.parentTask.isTrackingOnly
                    ? "🔗 Thuộc phiếu giao việc:"
                    : "🔗 Bài viết gốc:"}
                </span>{" "}
                <span className="font-mono font-bold">[{task.parentTask.code}]</span>{" "}
                <span className="font-semibold">{task.parentTask.title}</span>
              </div>
              {task.parentTask.project?.slug && (
                <a
                  href={buildTaskAppUrl(
                    task.parentTask.id,
                    task.parentTask.project.slug
                  )}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                >
                  Mở bài
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {loading && (
            <div className="py-12 text-center text-sm text-slate-500">
              Đang tải thông tin công việc...
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          {task && !loading && (
            <>
              {/* Quick Workflow Action Strip — Tách gọn cho Phiếu giao việc (chỉ 3 trạng thái: Chưa làm / Đang làm / Đã làm) vs Đầu việc có sản phẩm */}
              {(effectiveTab === "OVERVIEW" || effectiveTab === "OUTPUT_QC") &&
                (isTrackingOnlyTask ? (
                  <div
                    data-testid="drawer-tracking-action-bar"
                    className="rounded-2xl border border-slate-200/90 bg-slate-50/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Trạng thái:
                      </span>
                      <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 gap-0.5 shadow-2xs">
                        {(
                          [
                            {
                              value: "DRAFT",
                              label: "Chưa làm",
                              activeClass:
                                "bg-slate-800 text-white shadow-xs",
                            },
                            {
                              value: "IN_PROGRESS",
                              label: "Đang làm",
                              activeClass:
                                "bg-blue-600 text-white shadow-xs",
                            },
                            {
                              value: "DONE",
                              label: "Đã làm",
                              activeClass:
                                "bg-emerald-600 text-white shadow-xs",
                            },
                          ] as const
                        ).map((opt) => {
                          const isCurrent =
                            opt.value === "DONE"
                              ? task.status === "DONE" ||
                                task.status === "PUBLISHED" ||
                                task.status === "APPROVED_FINAL"
                              : task.status === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              data-testid={`drawer-tracking-status-${opt.value}`}
                              disabled={saving || isCurrent}
                              onClick={() =>
                                runPatch(
                                  { status: opt.value },
                                  `Đã chuyển trạng thái sang "${opt.label}".`
                                )
                              }
                              className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer disabled:cursor-default ${
                                isCurrent
                                  ? opt.activeClass
                                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {task.status !== "DONE" && childMediaOrders.length === 0 && (
                        <button
                          type="button"
                          data-testid="drawer-order-media-btn"
                          disabled={saving}
                          onClick={() => setOrderMediaOpen(true)}
                          title="Đặt đơn Design ảnh / Edit video cho đầu việc này"
                          className="rounded-xl border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-800 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Order (Des / Edit)
                        </button>
                      )}

                      {!isMediaProduction &&
                        task.status !== "DONE" &&
                        task.plannedDate !== getVnDateString() && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              runPatch(
                                { plannedDate: getVnDateString() },
                                "Đã đưa vào kế hoạch làm Hôm nay!"
                              )
                            }
                            className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pin className="w-3.5 h-3.5" />
                            Làm hôm nay
                          </button>
                        )}
                    </div>
                  </div>
                ) : (
                <div className="bg-slate-900 text-white rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                      Quy trình duyệt (Sửa: {task.revisionCount}/{task.maxRevisions})
                    </span>
                    {!linkOnlyOutput && (
                      <button
                        type="button"
                        onClick={() => setShowQcReference((prev) => !prev)}
                        className="text-xs font-medium text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        {showQcReference
                          ? "Ẩn tiêu chuẩn QC"
                          : `${qcCriteria.length} tiêu chuẩn QC`}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {task.status === "DRAFT" && (
                      <button
                        type="button"
                        data-testid="drawer-start-work-btn"
                        disabled={saving}
                        onClick={() =>
                          runPatch(
                            { status: "IN_PROGRESS" },
                            "Đã chuyển sang Đang làm!"
                          )
                        }
                        className="rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Bắt đầu làm
                      </button>
                    )}

                    {currentUserRole === "LEADER" &&
                      task.status === "BRIEF_REVIEW" && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            runPatch(
                              { action: "APPROVE_BRIEF" },
                              "Đã duyệt Brief cho nhân sự sản xuất."
                            )
                          }
                          className="rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Duyệt Brief
                        </button>
                      )}

                    {(currentUserRole === "LEADER" ||
                      task.status !== "BRIEF_REVIEW") &&
                      task.status !== "REQUESTER_REVIEW" &&
                      task.status !== "WAITING_APPROVAL" &&
                      task.status !== "APPROVED_FINAL" &&
                      task.status !== "PUBLISHED" &&
                      task.status !== "DONE" && (
                        <button
                          type="button"
                          data-testid="drawer-submit-review-btn"
                          disabled={saving}
                          onClick={() =>
                            runPatch(
                              { action: "SUBMIT_FOR_REVIEW" },
                              submitReviewMeta?.routesToRequester
                                ? "Đã gửi sản phẩm kiểm tra vòng 1!"
                                : "Đã đẩy bài lên hàng đợi Leader duyệt."
                            )
                          }
                          title={submitReviewMeta?.shortHint}
                          className={`rounded-xl text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                            submitReviewMeta?.routesToRequester
                              ? "bg-cyan-600 hover:bg-cyan-500"
                              : "bg-blue-600 hover:bg-blue-500"
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          {task.status === "REVISION_NEEDED"
                            ? submitReviewMeta?.revisionLabel || "Gửi duyệt lại"
                            : submitReviewMeta?.label || "Gửi Leader duyệt"}
                        </button>
                      )}

                    {canRound1Check && (
                      <>
                        <button
                          type="button"
                          data-testid="drawer-round1-escalate"
                          disabled={saving}
                          onClick={async () => {
                            await runPatch(
                              {
                                action: "REQUESTER_ESCALATE_TO_LEADER",
                                note: handoverNote.trim() || undefined,
                              },
                              task.parentTask
                                ? `Đã check đạt vòng 1, đồng bộ vào ${task.parentTask.code} & gửi Leader duyệt cuối!`
                                : `Đã check đạt vòng 1 & gửi ${task.code} lên Leader duyệt cuối!`
                            );
                            setHandoverNote("");
                          }}
                          className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {task.parentTask
                            ? "Đạt → Ghép bài & Gửi Leader duyệt cuối"
                            : "Đạt → Gửi Leader duyệt cuối"}
                        </button>
                        <button
                          type="button"
                          data-testid="drawer-round1-revise-toggle"
                          disabled={saving}
                          onClick={() => setShowRevisionPanel((p) => !p)}
                          className="rounded-xl bg-rose-500 hover:bg-rose-600 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Trả Media sửa
                        </button>
                      </>
                    )}

                    {currentUserRole === "LEADER" &&
                      task.status !== "APPROVED_FINAL" &&
                      task.status !== "PUBLISHED" &&
                      task.status !== "DONE" && (
                        <>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              runPatch(
                                { action: "APPROVE" },
                                "Đã duyệt Final thành công!"
                              )
                            }
                            className="rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Duyệt Final
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setShowRevisionPanel((p) => !p)}
                            className="rounded-xl bg-rose-500 hover:bg-rose-600 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Yêu cầu sửa
                          </button>
                        </>
                      )}

                    {task.status === "APPROVED_FINAL" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          runPatch(
                            { action: "MARK_PUBLISHED" },
                            "Đã đánh dấu Lên lịch / Đã đăng."
                          )
                        }
                        className="rounded-xl bg-teal-500 hover:bg-teal-600 text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        Đánh dấu Đã đăng
                      </button>
                    )}

                    {task.status !== "DONE" &&
                      task.status !== "PUBLISHED" &&
                      (currentUserRole === "LEADER" ||
                        !taskRequiresLeaderApproval(task) ||
                        task.status === "APPROVED_FINAL") && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            runPatch(
                              { action: "MARK_DONE" },
                              "Đã hoàn tất đầu việc!"
                            )
                          }
                          className="rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-100 px-3 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          Hoàn tất (Done)
                        </button>
                      )}

                    {!task.isMediaOrder &&
                      task.taskType !== "MEDIA_IMAGE" &&
                      task.taskType !== "MEDIA_VIDEO" &&
                      task.status !== "DONE" &&
                      task.status !== "PUBLISHED" &&
                      childMediaOrders.length === 0 && (
                        <button
                          type="button"
                          data-testid="drawer-order-media-btn"
                          disabled={saving}
                          onClick={() => setOrderMediaOpen(true)}
                          title="Đặt đơn Design ảnh / Edit video cho đầu việc này — Media sẽ gửi lại bạn check vòng 1 trước khi gửi Leader duyệt cuối"
                          className="rounded-xl bg-violet-500 hover:bg-violet-400 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Order (Des / Edit)
                        </button>
                      )}

                    {currentUserRole === "LEADER" &&
                      !isMediaBriefTask &&
                      !task.isOutsideDepartment &&
                      !task.caption?.trim() &&
                      !task.postFormat && (
                        <button
                          type="button"
                          data-testid="drawer-convert-tracking-btn"
                          disabled={saving}
                          onClick={() =>
                            runPatch(
                              { isTrackingOnly: true },
                              "Đã chuyển sang Phiếu giao việc (không duyệt Output)!"
                            )
                          }
                          title="Chuyển đầu việc cũ này sang chế độ Phiếu giao việc (ẩn Output & AI Check, làm bài trong Nội dung chi tiết)"
                          className="rounded-xl bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/40 text-sky-100 px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          Chuyển sang Phiếu giao việc
                        </button>
                      )}

                    {!isMediaProduction &&
                      task.status !== "DONE" &&
                      task.status !== "PUBLISHED" &&
                      task.plannedDate !== getVnDateString() && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            runPatch(
                              { plannedDate: getVnDateString() },
                              "Đã đưa vào kế hoạch làm Hôm nay (vẫn giữ nguyên Deadline gốc)!"
                            )
                          }
                          className="rounded-xl bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/40 text-indigo-100 px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pin className="w-3.5 h-3.5" />
                          Làm hôm nay
                        </button>
                      )}
                  </div>

                  {canRound1Check && (
                    <div className="pt-1">
                      <input
                        type="text"
                        data-testid="drawer-handover-note"
                        value={handoverNote}
                        onChange={(e) => setHandoverNote(e.target.value)}
                        placeholder="Ghi chú ngắn vòng 1 gửi Leader / lưu bàn giao (tùy chọn)..."
                        className="w-full rounded-xl bg-slate-800/90 border border-cyan-500/40 px-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {showRevisionPanel && canOpenRevisionPanel && (
                    <div className="bg-slate-800 rounded-xl p-3 space-y-2.5 border border-slate-700">
                      <div className="text-xs font-semibold text-rose-300">
                        {currentUserRole === "LEADER"
                          ? `Chọn lỗi vi phạm QC (${selectedQcFlags.length} lỗi):`
                          : `Phản hồi vòng 1 trả Media sửa (${selectedQcFlags.length} mục QC — không làm phiền Leader):`}
                      </div>
                      {currentUserRole === "LEADER" &&
                        isMediaBriefTask &&
                        getTaskAssignees(task).length === 0 && (
                          <div className="rounded-lg bg-amber-500/20 border border-amber-400/60 px-2.5 py-1.5 text-[11px] text-amber-100">
                            ⚠️ Đơn Media này chưa gán PIC thực hiện — hãy chọn PIC Media để bạn ấy nhận được thông báo feedback này.
                          </div>
                        )}
                      {currentUserRole === "LEADER" &&
                        childMediaOrders.some(
                          (c) =>
                            Boolean(c.assignee) ||
                            (c.assignees?.length ?? 0) > 0
                        ) && (
                          <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/50 px-2.5 py-1.5 text-[11px] text-emerald-100">
                            📣 Feedback &amp; yêu cầu sửa sẽ gửi đồng thời tới Nhân sự phụ trách và PIC Media của đơn liên kết (
                            {Array.from(
                              new Set(
                                childMediaOrders.flatMap((c) => [
                                  ...(c.assignee ? [c.assignee.name] : []),
                                  ...(c.assignees?.map((a) => a.user.name) ?? []),
                                ])
                              )
                            ).join(", ")}
                            ).
                          </div>
                        )}
                      <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                        {qcCriteria.map((c) => {
                          const checked = selectedQcFlags.includes(c.code);
                          return (
                            <label
                              key={c.code}
                              className={`flex items-start gap-2 rounded-lg p-2 text-[11px] cursor-pointer border ${
                                checked
                                  ? "bg-rose-500/20 border-rose-400 text-white"
                                  : "bg-slate-900/60 border-slate-700 text-slate-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleQcFlag(c.code)}
                                className="mt-0.5"
                              />
                              <span>
                                <strong>[{c.group}]</strong> {c.detail}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      <textarea
                        rows={2}
                        value={feedbackText}
                        onChange={(e) => setFeedbackText(e.target.value)}
                        placeholder="Nhập hướng dẫn chỉnh sửa cụ thể cho nhân sự..."
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRevisionPanel(false)}
                          className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
                        >
                          Đóng
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            await runPatch(
                              {
                                action: "REQUEST_REVISION",
                                qcFlags: selectedQcFlags,
                                feedback: feedbackText,
                              },
                              "Đã trả bài yêu cầu sửa & gửi thông báo."
                            );
                            setShowRevisionPanel(false);
                            setFeedbackText("");
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Gửi yêu cầu sửa
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                ))}

              {!isTrackingOnlyTask &&
                showQcReference &&
                (effectiveTab === "OVERVIEW" || effectiveTab === "OUTPUT_QC") && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Tiêu chuẩn kiểm duyệt Output ({qcCriteria.length} mục)
                  </h4>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {qcCriteria.map((c) => (
                      <div
                        key={c.code}
                        className="text-xs bg-white rounded-lg border border-slate-200 px-3 py-2"
                      >
                        <span className="font-bold text-blue-700 mr-1.5">
                          {c.code}
                        </span>
                        <span className="font-semibold text-slate-800 mr-1.5">
                          [{c.owner} • {c.group}]
                        </span>
                        <span className="text-slate-600">{c.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 1: OVERVIEW */}
              {effectiveTab === "OVERVIEW" && (
                <div className="space-y-4">
                  {editMode ? (
                    (() => {
                      const canManageCurrent =
                        currentUserRole === "LEADER" ||
                        (!isNoProjectSlug(task.project.slug) &&
                          leadProjectIds.includes(task.project.id));
                      const canReassignTask =
                        canManageCurrent ||
                        ((task.isMediaOrder ||
                          task.taskType === "MEDIA_IMAGE" ||
                          task.taskType === "MEDIA_VIDEO") &&
                          task.requester.id === effectiveUserId);
                      const selectableProjects =
                        currentUserRole === "LEADER"
                          ? projects
                          : projects.filter(
                              (p) =>
                                p.id === task.project.id ||
                                leadProjectIds.includes(p.id)
                            );
                      return (
                        <TaskDrawerEditForm
                          task={task}
                          users={users}
                          projects={selectableProjects}
                          canChangeProject={canManageCurrent}
                          canReassign={canReassignTask}
                          saving={saving}
                          onCancel={() => setEditMode(false)}
                          onSave={runPatch}
                        />
                      );
                    })()
                  ) : (
                    <div>
                      {task.requesterCheckedAt && (
                        <div
                          data-testid="drawer-round1-checked-banner"
                          className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50/85 px-3 py-2 text-xs text-emerald-950 space-y-0.5"
                        >
                          <div className="font-extrabold flex items-center gap-1.5 text-emerald-800">
                            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>
                              Đã check vòng 1 bởi{" "}
                              {task.requesterCheckedByName ||
                                task.requester?.name ||
                                "Người Order"}
                            </span>
                            <span className="text-[10px] font-semibold text-emerald-700/80">
                              • {formatVnDateTime(task.requesterCheckedAt)}
                            </span>
                          </div>
                          {task.requesterCheckNote && (
                            <p className="text-[11px] text-emerald-900/90 pl-5">
                              &ldquo;{task.requesterCheckNote}&rdquo;
                            </p>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <TaskTypeBadge taskType={task.taskType} />
                        <TaskPriorityBadge priority={task.priority} />
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                          <PlatformLogo platform={task.platform} size="xs" />
                          <strong className="text-slate-800">
                            {getPlatformChannelMeta(task.platform).displayLabel}
                          </strong>
                          {task.publishChannel && (
                            <span className="text-blue-700 font-semibold">
                              → {task.publishChannel}
                            </span>
                          )}
                        </span>
                        {task.isMediaOrder && (
                          <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                            {task.taskType === "MEDIA_VIDEO"
                              ? `Số lượng video: ${task.quantity}`
                              : `Số lượng ảnh: ${task.quantity}`}
                          </span>
                        )}
                        {task.tiktokMetaJson ? (
                          (() => {
                            const tt = normalizeTikTokEpisodeMeta(task.tiktokMetaJson);
                            return (
                              <span className="text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded">
                                TikTok{tt.seriesName ? ` · ${tt.seriesName}` : ""}
                                {tt.episodeNumber ? ` (Tập ${tt.episodeNumber})` : ""}
                              </span>
                            );
                          })()
                        ) : task.contentPillar ? (
                          <span className="text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded">
                            Matrix: {task.contentPillar}
                            {task.campaignWeek
                              ? ` (Tuần ${task.campaignWeek})`
                              : ""}
                          </span>
                        ) : null}
                        {task.isOutsideDepartment && (
                          <span className="text-xs font-bold text-orange-800 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded">
                            📋 Đơn Ngoài Team
                            {task.externalSenderName
                              ? `: ${task.externalSenderName}`
                              : ""}
                          </span>
                        )}
                      </div>
                      <h2 className="text-lg font-bold text-slate-900">
                        {task.title}
                      </h2>
                    </div>
                  )}

                  {task.isOutsideDepartment && !editMode && (
                    <TaskDrawerExternalCard
                      task={task}
                      users={users}
                      currentUserRole={currentUserRole}
                      saving={saving}
                      onPatch={runPatch}
                    />
                  )}

                  {task.revisionCount >= task.maxRevisions && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-rose-800">
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>
                        Đã chạm ngưỡng tối đa {task.revisionCount}/
                        {task.maxRevisions} lần sửa theo quy trình!
                      </span>
                    </div>
                  )}

                  {/* Khung nổi bật hiển thị Feedback mới nhất từ Leader / Người Order ngay tại tab Thông tin & Brief */}
                  {latestFeedbackEntry &&
                    (task.status === "REVISION_NEEDED" ||
                      latestFeedbackEntry.author?.role === "LEADER" ||
                      isMediaBriefTask) && (
                      <div
                        data-testid="drawer-overview-feedback-banner"
                        className={`rounded-2xl border p-3.5 space-y-1.5 text-xs ${
                          task.status === "REVISION_NEEDED" ||
                          latestFeedbackEntry.author?.role === "LEADER"
                            ? "bg-rose-50 border-rose-200 text-rose-950"
                            : "bg-sky-50/80 border-sky-200 text-sky-950"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-extrabold">
                            <MessageSquare
                              className={`w-4 h-4 shrink-0 ${
                                task.status === "REVISION_NEEDED" ||
                                latestFeedbackEntry.author?.role === "LEADER"
                                  ? "text-rose-600"
                                  : "text-sky-600"
                              }`}
                            />
                            <span>
                              {latestFeedbackEntry.author?.role === "LEADER"
                                ? `Feedback mới nhất từ Leader (${latestFeedbackEntry.author.name})`
                                : `Feedback mới nhất từ ${latestFeedbackEntry.author?.name || "Nhân sự"}`}
                            </span>
                            {latestFeedbackEntry.fromParentCode && (
                              <span className="rounded-md bg-white border border-current/20 px-1.5 py-0.5 text-[10px] font-bold">
                                Từ bài gốc {latestFeedbackEntry.fromParentCode}
                              </span>
                            )}
                            <span className="text-[11px] font-semibold opacity-70">
                              • {formatVnDateTime(latestFeedbackEntry.createdAt)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab("CHAT")}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition ${
                              task.status === "REVISION_NEEDED" ||
                              latestFeedbackEntry.author?.role === "LEADER"
                                ? "bg-rose-600 hover:bg-rose-700 text-white"
                                : "bg-sky-600 hover:bg-sky-700 text-white"
                            }`}
                          >
                            Mở Chat &amp; Phản hồi ({commentCount}) →
                          </button>
                        </div>
                        <p className="text-xs leading-relaxed whitespace-pre-line">
                          {latestFeedbackEntry.content}
                        </p>
                      </div>
                    )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-amber-50/60 rounded-xl p-3.5 border border-amber-200/80 text-xs">
                    <div>
                      <div className="text-slate-400 mb-1">
                        Người thực hiện
                        {getTaskAssignees(task).length > 1 && (
                          <span className="ml-1 text-[10px] font-bold text-blue-700">
                            ({getTaskAssignees(task).length})
                          </span>
                        )}
                      </div>
                      {getTaskAssignees(task).length > 1 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {getTaskAssignees(task).map((u) => (
                            <div
                              key={u.id}
                              className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-200/90 pl-0.5 pr-2 py-0.5 font-semibold text-slate-800 max-w-full"
                            >
                              <PirateAvatar
                                name={u.name}
                                color={u.avatarColor}
                                scope={u.departmentScope}
                                pirateCharacter={u.pirateCharacter}
                                size="sm"
                              />
                              <span className="truncate text-[11px]">{u.name}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <TaskAssigneesBadges task={task} size="sm" />
                      )}
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">Người tạo / Order</div>
                      <div className="flex items-center gap-2 font-semibold text-slate-800">
                        <PirateAvatar
                          name={task.requester.name}
                          color={task.requester.avatarColor}
                          pirateCharacter={task.requester.pirateCharacter}
                          size="sm"
                        />
                        <span className="truncate">{task.requester.name}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-0.5">Deadline</div>
                      <div
                        className={`font-semibold ${
                          overdue ? "text-rose-600" : "text-slate-800"
                        }`}
                      >
                        {formatVnDateTime(task.dueAt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-0.5">
                        {isTrackingOnlyTask ? "Số lượng" : "Lịch đăng dự kiến"}
                      </div>
                      <div className="font-semibold text-slate-800">
                        {isTrackingOnlyTask
                          ? `${task.quantity || 1} đầu việc`
                          : formatVnDateTime(task.scheduledPublishAt)}
                      </div>
                    </div>
                  </div>

                  {/* Chỉ hiện danh sách bài viết liên kết nếu đã có bài con gắn vào phiếu */}
                  {childContentPosts.length > 0 && (
                    <div
                      data-testid="drawer-child-content-posts"
                      className="rounded-2xl border border-sky-200 bg-sky-50/55 p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-sky-950">
                          <PenLine className="w-4 h-4 text-sky-600 shrink-0" />
                          <span>
                            Bài viết liên kết ({childContentPosts.length})
                          </span>
                          <span className="rounded-full bg-white border border-sky-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                            {approvedChildContentCount} đã duyệt
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {childContentPosts.map((post) => (
                          <div
                            key={post.id}
                            className="rounded-xl border border-sky-200/80 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-[10px] font-bold bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded">
                                  {post.code}
                                </span>
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {post.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                                <TaskStatusBadge status={post.status} />
                              </div>
                            </div>
                            <a
                              href={buildTaskAppUrl(post.id, task.project.slug, {
                                tab: "CONTENT_CALENDAR",
                              })}
                              className="rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                            >
                              Mở bài
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {childMediaOrders.length > 0 && (
                    <div
                      data-testid="drawer-child-media-orders"
                      className="rounded-2xl border border-violet-200 bg-violet-50/55 p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-violet-950">
                          <Camera className="w-4 h-4 text-violet-600 shrink-0" />
                          <span>
                            Đơn Order liên kết ({childMediaOrders.length})
                          </span>
                          <span className="text-[11px] font-medium text-violet-700/80 hidden sm:inline">
                            • Media nộp → bạn check vòng 1 → gửi Leader duyệt cuối
                          </span>
                        </div>
                        {!task.isMediaOrder &&
                          task.status !== "DONE" &&
                          task.status !== "PUBLISHED" && (
                            <button
                              type="button"
                              onClick={() => setOrderMediaOpen(true)}
                              className="rounded-lg border border-violet-300 bg-white hover:bg-violet-100 text-violet-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              + Order thêm
                            </button>
                          )}
                      </div>

                      <div className="space-y-1.5">
                        {childMediaOrders.map((child) => {
                          const needsMyRound1 =
                            child.status === "REQUESTER_REVIEW" &&
                            currentUserRole !== "LEADER" &&
                            effectiveUserId &&
                            canUserReviewRound1(
                              {
                                ...child,
                                parentTask: {
                                  id: task.id,
                                  assigneeId: task.assignee?.id ?? null,
                                  requesterId: task.requester.id,
                                  assignees: task.assignees,
                                },
                              },
                              { id: effectiveUserId, role: currentUserRole }
                            );
                          return (
                            <div
                              key={child.id}
                              className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-white ${
                                needsMyRound1
                                  ? "border-cyan-300 ring-1 ring-cyan-200/80"
                                  : "border-violet-200/80"
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono text-[10px] font-bold bg-violet-100 text-violet-800 px-1.5 py-0.5 rounded">
                                    {child.code}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenRelatedTask?.(
                                        child.id,
                                        `Về ${task.code}`
                                      )
                                    }
                                    className="text-left text-xs font-bold text-slate-900 hover:text-violet-700 truncate cursor-pointer"
                                  >
                                    {child.title}
                                  </button>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                                  {child.assignee && (
                                    <span>PIC Media: <strong>{child.assignee.name}</strong></span>
                                  )}
                                  <TaskStatusBadge status={child.status} />
                                  {child.requesterCheckedAt && (
                                    <span className="text-emerald-700 font-semibold">
                                      ✅ Đã check V1
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenRelatedTask?.(
                                    child.id,
                                    `Về ${task.code}`
                                  )
                                }
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0 ${
                                  needsMyRound1
                                    ? "bg-cyan-600 hover:bg-cyan-700 text-white shadow-xs"
                                    : "border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
                                }`}
                              >
                                {needsMyRound1 ? "👀 Check vòng 1" : "Mở đơn →"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(isMediaBriefTask || orderReferenceGallery.length > 0) && (
                    <div
                      data-testid="drawer-order-demo-section"
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        orderReferenceGallery.length > 0
                          ? "border-amber-300/90 bg-amber-50/45"
                          : "border-slate-200 bg-slate-50/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-amber-950">
                            🖼️ Bản Demo &amp; Tư liệu từ người Order (
                            {orderReferenceGallery.length})
                          </span>
                        </div>
                        <label
                          data-testid="drawer-upload-order-ref-label"
                          className={`rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                            saving || uploadingRefImg
                              ? "opacity-60 pointer-events-none"
                              : ""
                          }`}
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-amber-700" />
                          {uploadingRefImg
                            ? "Đang tải ảnh..."
                            : "+ Tải ảnh Demo / Mẫu"}
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            data-testid="drawer-upload-order-ref-input"
                            className="hidden"
                            disabled={saving || uploadingRefImg}
                            onChange={(e) => {
                              void handleUploadOrderRefImages(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>

                      <AssetPreviewGallery
                        items={orderReferenceGallery}
                        emptyText="Người order chưa đính kèm ảnh demo hay link tư liệu nào — có thể bấm '+ Tải ảnh Demo / Mẫu' để bổ sung trực tiếp."
                        removing={saving}
                        onRemove={(assetId) =>
                          void runPatch(
                            { deleteAssetId: assetId },
                            "Đã gỡ tệp tư liệu."
                          )
                        }
                        testIdPrefix="drawer-order-demo-gallery"
                      />

                      {task.parentTask?.caption?.trim() && (
                        <div className="rounded-xl border border-indigo-200/80 bg-white/90 px-3 py-2 text-xs space-y-1">
                          <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-indigo-700">
                            📝 Caption bài viết gốc ({task.parentTask.code})
                          </div>
                          <p className="text-slate-700 whitespace-pre-line leading-relaxed max-h-36 overflow-y-auto">
                            {task.parentTask.caption}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {Boolean(task.tiktokMetaJson) &&
                    (() => {
                      const tt = normalizeTikTokEpisodeMeta(task.tiktokMetaJson);
                      const hasAny = Boolean(
                        tt.hook ||
                          tt.storyline ||
                          tt.textOnScreen ||
                          tt.ctaComment ||
                          tt.audioSfx ||
                          tt.verificationNote ||
                          tt.industries.length > 0
                      );
                      if (!hasAny) return null;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-extrabold uppercase tracking-wider text-slate-700">
                              🎬 Khung ý tập TikTok
                              {tt.episodeNumber ? ` — Tập ${tt.episodeNumber}` : ""}
                            </span>
                            {tt.industries.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {tt.industries.map((ind) => (
                                  <span
                                    key={ind}
                                    className="rounded-full bg-violet-100 text-violet-900 px-2 py-0.5 text-[10px] font-bold"
                                  >
                                    {ind}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          {tt.hook && (
                            <div className="rounded-lg bg-rose-50/70 border border-rose-200/80 px-2.5 py-1.5">
                              <span className="font-bold text-rose-800">🎣 Hook 3–5s: </span>
                              <span className="text-slate-800 whitespace-pre-wrap">{tt.hook}</span>
                            </div>
                          )}
                          {tt.storyline && (
                            <div>
                              <span className="font-bold text-slate-700">Mạch kể chuyện: </span>
                              <span className="text-slate-700 whitespace-pre-wrap">{tt.storyline}</span>
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {tt.textOnScreen && (
                              <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                                <span className="font-bold text-slate-600">Text on screen: </span>
                                <span className="text-slate-800">{tt.textOnScreen}</span>
                              </div>
                            )}
                            {tt.ctaComment && (
                              <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                                <span className="font-bold text-slate-600">Câu chốt / CTA: </span>
                                <span className="text-slate-800">{tt.ctaComment}</span>
                              </div>
                            )}
                            {tt.audioSfx && (
                              <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                                <span className="font-bold text-slate-600">Âm thanh / SFX: </span>
                                <span className="text-slate-800">{tt.audioSfx}</span>
                              </div>
                            )}
                            {tt.verificationNote && (
                              <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                                <span className="font-bold text-slate-600">Kiểm chứng: </span>
                                <span className="text-slate-800">{tt.verificationNote}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                  {(() => {
                    const briefItems = normalizeMediaBriefItems(
                      task.mediaBriefItemsJson
                    );
                    const hasScriptBrief = briefItems.some((it) =>
                      Boolean(it.videoKind || it.shootScript || it.editScript)
                    );
                    const shouldShowBrief =
                      task.isMediaOrder ||
                      task.taskType === "MEDIA_IMAGE" ||
                      task.taskType === "MEDIA_VIDEO" ||
                      hasScriptBrief;
                    if (!shouldShowBrief) return null;
                    const isVideoMedia =
                      task.taskType === "MEDIA_VIDEO" || hasScriptBrief;
                    return (
                      <div className="rounded-xl border border-blue-200/80 bg-blue-50/20 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                            {isVideoMedia
                              ? hasScriptBrief && !task.isMediaOrder
                                ? `Kịch bản chi tiết (${briefItems.length} video)`
                                : `Brief chi tiết từng video (${briefItems.length || task.quantity} video)`
                              : `Brief chi tiết từng ảnh (${briefItems.length || task.quantity} ảnh)`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingMediaBrief((v) => !v)}
                            className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            {editingMediaBrief ? "Hủy" : "Sửa / Thêm"}
                          </button>
                        </div>

                        {editingMediaBrief ? (
                          <div className="space-y-2.5">
                            <MediaBriefItemsEditor
                              items={mediaBriefDraft}
                              onChange={setMediaBriefDraft}
                              isVideo={isVideoMedia}
                              compact
                            />
                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={async () => {
                                  await runPatch(
                                    {
                                      mediaBriefItemsJson: mediaBriefDraft,
                                      quantity: Math.max(
                                        1,
                                        mediaBriefDraft.length
                                      ),
                                    },
                                    `Đã cập nhật brief chi tiết ${
                                      isVideoMedia ? "từng video" : "từng ảnh"
                                    }.`
                                  );
                                  setEditingMediaBrief(false);
                                }}
                                className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                              >
                                {saving ? "Đang lưu..." : "Lưu chi tiết"}
                              </button>
                            </div>
                          </div>
                        ) : briefItems.length === 0 ? (
                          <div className="text-xs text-slate-500">
                            Chưa nhập chi tiết từng{" "}
                            {isVideoMedia ? "video" : "ảnh"} — bấm{" "}
                            <strong>Sửa / Thêm</strong> để bổ sung tỷ lệ, nội dung và mẫu.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {briefItems.map((it, idx) =>
                              isVideoMedia ? (
                                <VideoScriptBriefViewer
                                  key={it.id}
                                  item={it}
                                  index={idx}
                                  compact={!useCenteredPopup}
                                />
                              ) : (
                                <ImageBriefItemViewer
                                  key={it.id}
                                  item={it}
                                  index={idx}
                                />
                              )
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {task.description && (
                    <div className="rounded-xl border border-slate-200 p-3.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Brief / Mô tả yêu cầu
                      </div>
                      <p className="text-sm text-slate-700 whitespace-pre-line">
                        {task.description}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: CHAT & FEEDBACK TRỰC TIẾP TRONG TASK */}
              {effectiveTab === "CHAT" && (
                <div className="space-y-3">
                  {parentFeedbackComments.length > 0 && task.parentTask && (
                    <div
                      data-testid="drawer-parent-feedback-box"
                      className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-amber-950 flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          Feedback từ bài viết gốc [{task.parentTask.code}] —{" "}
                          {task.parentTask.title} ({parentFeedbackComments.length})
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {parentFeedbackComments.map((pc) => (
                          <div
                            key={pc.id}
                            className={`rounded-xl border px-3 py-2 space-y-1 ${
                              pc.author?.role === "LEADER"
                                ? "bg-rose-50/90 border-rose-200"
                                : "bg-white border-amber-200/80"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                              <span className="font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                                {pc.author?.name || "Nhân sự"}
                                {pc.author?.role === "LEADER" && (
                                  <span className="rounded bg-rose-600 text-white px-1.5 py-0.2 text-[9.5px] font-black">
                                    Leader
                                  </span>
                                )}
                              </span>
                              <span className="text-[10.5px] text-slate-400">
                                {formatVnDateTime(pc.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                              {pc.content}
                            </p>
                            {pc.attachmentUrl && (
                              <a
                                href={pc.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Xem ảnh / link đính kèm
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <TaskFeedbackChat
                    taskId={task.id}
                    taskCode={task.code}
                    initialComments={task.comments ?? []}
                    hasInitialSnapshot
                    users={users}
                    currentUserId={effectiveUserId}
                    currentUserRole={currentUserRole}
                    maxHeightClass={useCenteredPopup ? "max-h-[54vh]" : "max-h-[420px]"}
                    onCommentsChanged={(nextComments) => {
                      const prevCount =
                        task.comments?.length ?? task._count?.comments ?? 0;
                      const updatedTask: TaskItem = {
                        ...task,
                        comments: nextComments,
                        _count: {
                          comments: nextComments.length,
                          activityLogs: task._count?.activityLogs,
                        },
                      };
                      setTask(updatedTask);
                      if (nextComments.length !== prevCount) {
                        onUpdated(updatedTask);
                      }
                    }}
                  />
                </div>
              )}

              {/* TAB 3: OUTPUT & AI CHECK (Ẩn hoàn toàn với Phiếu giao việc theo dõi) */}
              {!isTrackingOnlyTask && effectiveTab === "OUTPUT_QC" && (
                <TaskDrawerQcTab
                  task={task}
                  currentUserRole={currentUserRole}
                  linkOnlyOutput={linkOnlyOutput}
                  saving={saving}
                  aiConfig={aiConfig}
                  aiResult={savedAiResult}
                  aiLoading={aiCheckingTaskId === task.id}
                  aiError={aiErrorsByTaskId[task.id] ?? null}
                  onRunAiCheck={(focus) => {
                    void runAiCheckForTask(task, focus);
                  }}
                  onRunPatch={runPatch}
                />
              )}

              {/* TAB 4: SUBTASKS & LOGS */}
              {effectiveTab === "SUBTASKS_LOG" && (
                <TaskDrawerSubtasksLog
                  task={task}
                  users={users}
                  onTaskUpdated={(updated) => {
                    setTask(updated);
                    syncDrafts(updated);
                    onUpdated(updated);
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDeleteModal
        open={confirmDeleteOpen}
        itemName={task ? `${task.code} — ${task.title}` : ""}
        toneMode="PIRATE"
        loading={saving}
        onConfirm={handleConfirmDeleteTask}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      {task && orderMediaOpen && (
        <CreateTaskModal
          open={orderMediaOpen}
          onClose={() => setOrderMediaOpen(false)}
          projects={projects}
          users={users}
          initialCapacity={[]}
          currentUserId={effectiveUserId || undefined}
          defaultOrderMode="MEDIA"
          defaultProjectId={
            isNoProjectSlug(task.project.slug) ? "" : task.project.id
          }
          defaultParentTaskId={task.id}
          defaultParentLabel={`${task.code} • ${task.title}`}
          defaultParentAssetsCount={task.assets?.length ?? 0}
          defaultTitle={task.title}
          onCreated={(createdOrder) => {
            setOrderMediaOpen(false);
            setTask((prev) => {
              if (!prev) return prev;
              const nextChild = {
                id: createdOrder.id,
                code: createdOrder.code,
                title: createdOrder.title,
                status: createdOrder.status,
                taskType: createdOrder.taskType,
                isMediaOrder: createdOrder.isMediaOrder,
                dueAt: createdOrder.dueAt,
                requesterId: createdOrder.requester.id,
                requesterCheckedAt: createdOrder.requesterCheckedAt ?? null,
                requesterCheckedByName: createdOrder.requesterCheckedByName ?? null,
                assignee: createdOrder.assignee,
                assignees: createdOrder.assignees,
                requester: {
                  id: createdOrder.requester.id,
                  name: createdOrder.requester.name,
                  role: createdOrder.requester.role,
                },
              };
              const updatedTask: TaskItem = {
                ...prev,
                childTasks: [
                  nextChild,
                  ...(prev.childTasks ?? []).filter((c) => c.id !== nextChild.id),
                ],
              };
              onUpdated(updatedTask);
              return updatedTask;
            });
            showToast(
              `Đã gửi Order ${createdOrder.code}! Khi Media nộp bài sẽ tự về cho bạn check vòng 1 trước khi gửi Leader duyệt cuối.`
            );
          }}
        />
      )}
    </div>
  );
}
