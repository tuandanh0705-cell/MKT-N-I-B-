"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calendar,
  Check,
  FileSpreadsheet,
  Layers,
  MoreHorizontal,
  Plus,
  Settings2,
  LayoutGrid,
  FolderOpen,
  BookOpen,
  Camera,
  TableProperties,
  PenLine,
  Link2,
  ExternalLink,
  Table2,
} from "lucide-react";
import { CreateTaskModal } from "@/components/create-task-modal";
import {
  AiAndStandardsModal,
  type AiAndStandardsTab,
} from "@/components/ai-and-standards-modal";
import { TaskDrawer } from "@/components/task-drawer";
import { PlatformLogo } from "@/components/platform-logo";
import { ProjectContentOverviewPanel } from "@/components/project-content-overview";
import { ProjectContentMatrixPanel } from "@/components/project-content-matrix";
import { ProjectContentCalendarPanel } from "@/components/project-content-calendar";
import {
  ProjectContentOptionsModal,
  type AppliedOptionRename,
} from "@/components/project-content-options-modal";
import { ProjectPublishCalendarPanel } from "@/components/project-publish-calendar";
import { MediaBriefBoard } from "@/components/media-brief-board";
import {
  ContentPostEditorModal,
  type ContentPostPrefill,
} from "@/components/content-post-editor-modal";
import { TikTokSeriesPanel } from "@/components/tiktok-series-panel";
import { TikTokContentPlanPanel } from "@/components/tiktok-content-plan-panel";
import { TikTokScriptsWorkspace } from "@/components/tiktok-scripts-workspace";
import {
  TikTokEpisodeModal,
  type TikTokEpisodePrefill,
} from "@/components/tiktok-episode-modal";
import { GroupSeedingMatrixPanel } from "@/components/group-seeding-matrix-panel";
import {
  PushPostToGroupModal,
  PullPostsToGroupModal,
} from "@/components/forward-to-group-modal";
import { useToast } from "@/components/toast-provider";
import type { GroupSeedingBundle } from "@/lib/group-seeding";
import {
  getProjectContentOptions,
  normalizeContentMatrix,
  isContentTaskItem,
  type ProjectContentOptionKind,
} from "@/lib/content-plan";
import {
  ALL_PROJECT_CHANNELS,
  PROJECT_CHANNEL_META,
  getNextEpisodeNumberForSeries,
  getProjectEnabledChannels,
  isTaskInChannel,
  normalizeTikTokSeriesList,
  resolveTaskChannelKey,
  type ProjectChannelKey,
} from "@/lib/tiktok-plan";
import type { MediaBriefItem } from "@/lib/media-brief";
import { buildProjectChannelSuggestions } from "@/lib/platform-meta";
import type { GeminiConfigInfo } from "@/lib/gemini-shared";
import type {
  CapacityItem,
  ProjectChannelSuggestions,
  SimpleProject,
  SimpleUser,
  TaskItem,
} from "@/types/crm";
import type { TaskType, UserRole } from "@/generated/prisma/client";

export type ProjectViewTab =
  | "OVERVIEW"
  | "MATRIX"
  | "CONTENT_CALENDAR"
  | "TIKTOK_SERIES"
  | "TIKTOK_SCRIPTS"
  | "GROUP_DIRECTORY"
  | "GROUP_DISPATCH"
  | "CALENDAR"
  | "MEDIA_BRIEF";

interface ProjectWorkspaceProps {
  project: SimpleProject;
  membersLabel: string[];
  canManageProject?: boolean;
  initialTasks: TaskItem[];
  initialArchivedCount?: number;
  allAccessibleProjects: SimpleProject[];
  users: SimpleUser[];
  capacity: CapacityItem[];
  baseChannelSuggestions?: ProjectChannelSuggestions;
  currentUserId: string;
  currentUserRole: UserRole;
  currentUserLeadProjectIds?: string[];
  initialAiConfig?: GeminiConfigInfo;
  initialGroupSeedingBundle?: GroupSeedingBundle | null;
  initialTab?: string;
  initialTaskId?: string;
  initialOpenChat?: boolean;
  initialParentTaskId?: string;
}

const VALID_TABS: ProjectViewTab[] = [
  "OVERVIEW",
  "MATRIX",
  "CONTENT_CALENDAR",
  "TIKTOK_SERIES",
  "TIKTOK_SCRIPTS",
  "GROUP_DIRECTORY",
  "GROUP_DISPATCH",
  "CALENDAR",
  "MEDIA_BRIEF",
];

const EMPTY_GROUP_BUNDLE: GroupSeedingBundle = {
  projectGroups: [],
  sharedGroups: [],
  dispatches: [],
  commentLogs: [],
};

export function ProjectWorkspace({
  project: initialProject,
  membersLabel,
  canManageProject = true,
  initialTasks,
  initialArchivedCount = 0,
  allAccessibleProjects,
  users,
  capacity,
  baseChannelSuggestions,
  currentUserId,
  currentUserRole,
  currentUserLeadProjectIds,
  initialAiConfig = {
    configured: false,
    source: "NONE",
    maskedKey: null,
    model: "gemini-3.8-flash",
  },
  initialGroupSeedingBundle = null,
  initialTab,
  initialTaskId,
  initialOpenChat = false,
  initialParentTaskId,
}: ProjectWorkspaceProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const initialMatchedTask = initialTaskId
    ? initialTasks.find((t) => t.id === initialTaskId) || null
    : null;
  const initialTrackingParent =
    !initialTaskId && initialParentTaskId
      ? initialTasks.find(
          (t) => t.id === initialParentTaskId && Boolean(t.isTrackingOnly)
        ) || null
      : null;
  const normalizedTab =
    initialTab === "CONTENT_DETAIL" || initialTrackingParent
      ? "CONTENT_CALENDAR"
      : initialTab && VALID_TABS.includes(initialTab as ProjectViewTab)
        ? (initialTab as ProjectViewTab)
        : initialMatchedTask && isContentTaskItem(initialMatchedTask)
          ? "CONTENT_CALENDAR"
          : "OVERVIEW";

  const [prevInitialProject, setPrevInitialProject] =
    useState<SimpleProject>(initialProject);
  const [project, setProject] = useState<SimpleProject>(initialProject);
  if (prevInitialProject !== initialProject) {
    setPrevInitialProject(initialProject);
    setProject(initialProject);
  }

  const [prevInitialTasks, setPrevInitialTasks] =
    useState<TaskItem[]>(initialTasks);
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks);
  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }
  const [archivedCount, setArchivedCount] = useState<number>(initialArchivedCount);
  const [archiveSyncTick, setArchiveSyncTick] = useState(0);

  const [aiConfig, setAiConfig] = useState<GeminiConfigInfo>(initialAiConfig);
  const [aiModalTab, setAiModalTab] = useState<AiAndStandardsTab | null>(null);
  const [optionsModalTab, setOptionsModalTab] =
    useState<ProjectContentOptionKind | null>(null);
  const [optionRenameBatch, setOptionRenameBatch] = useState<{
    id: number;
    renames: AppliedOptionRename[];
  } | null>(null);
  const [viewMode, setViewMode] = useState<ProjectViewTab>(normalizedTab);
  const enabledChannels = useMemo(
    () => getProjectEnabledChannels(project.overviewJson),
    [project.overviewJson]
  );
  const [activeChannel, setActiveChannel] = useState<ProjectChannelKey>(() => {
    if (normalizedTab === "TIKTOK_SERIES" || normalizedTab === "TIKTOK_SCRIPTS") {
      return "TIKTOK";
    }
    if (
      normalizedTab === "GROUP_DIRECTORY" ||
      normalizedTab === "GROUP_DISPATCH"
    ) {
      return "GROUP_SEEDING";
    }
    if (initialMatchedTask) {
      return resolveTaskChannelKey(
        initialMatchedTask.platform,
        getProjectEnabledChannels(initialProject.overviewJson)
      );
    }
    const initEnabled = getProjectEnabledChannels(initialProject.overviewJson);
    return initEnabled[0] ?? "FACEBOOK";
  });
  const effectiveChannel: ProjectChannelKey = enabledChannels.includes(
    activeChannel
  )
    ? activeChannel
    : enabledChannels[0] ?? "FACEBOOK";

  const [channelMenuOpen, setChannelMenuOpen] = useState(false);
  const [savingChannels, setSavingChannels] = useState(false);
  const channelMenuRef = useRef<HTMLDivElement | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const [tiktokSeriesFilter, setTiktokSeriesFilter] = useState("ALL");
  const [tiktokCreatePrefill, setTiktokCreatePrefill] =
    useState<TikTokEpisodePrefill | null>(null);
  const [openScriptSheetIds, setOpenScriptSheetIds] = useState<string[]>([]);

  // Dữ liệu nền tảng Group & Seeding (Kho Group + Phân phối bài + Nhật ký cmt)
  const [groupBundle, setGroupBundle] = useState<GroupSeedingBundle>(
    initialGroupSeedingBundle ?? EMPTY_GROUP_BUNDLE
  );
  const [groupBundleLoaded, setGroupBundleLoaded] = useState<boolean>(
    Boolean(initialGroupSeedingBundle)
  );
  const [groupRefreshTick, setGroupRefreshTick] = useState(0);
  const [pushToGroupTask, setPushToGroupTask] = useState<TaskItem | null>(null);
  const [pullToGroupOpen, setPullToGroupOpen] = useState(false);

  const hasGroupSeedingEnabled = enabledChannels.includes("GROUP_SEEDING");

  useEffect(() => {
    if (!hasGroupSeedingEnabled && effectiveChannel !== "GROUP_SEEDING") return;
    if (groupBundleLoaded && groupRefreshTick === 0) return;
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/projects/${project.id}/groups`);
        if (!res.ok) return;
        const data = (await res.json()) as GroupSeedingBundle;
        if (active) {
          setGroupBundle(data);
          setGroupBundleLoaded(true);
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [
    project.id,
    hasGroupSeedingEnabled,
    effectiveChannel,
    groupBundleLoaded,
    groupRefreshTick,
  ]);

  useEffect(() => {
    if (!channelMenuOpen && !moreMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        channelMenuOpen &&
        channelMenuRef.current &&
        !channelMenuRef.current.contains(target)
      ) {
        setChannelMenuOpen(false);
      }
      if (
        moreMenuOpen &&
        moreMenuRef.current &&
        !moreMenuRef.current.contains(target)
      ) {
        setMoreMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setChannelMenuOpen(false);
        setMoreMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [channelMenuOpen, moreMenuOpen]);

  const [createOpen, setCreateOpen] = useState(false);
  const [matrixDefaults, setMatrixDefaults] = useState<{
    pillar?: string;
    week?: number;
    title?: string;
    taskType?: TaskType;
    orderMode?: "MEDIA" | "TASK";
    videoKind?: "SHOOT_AND_EDIT" | "EDIT_ONLY";
    outsideDepartment?: boolean;
    parentTaskId?: string;
    parentLabel?: string;
    parentAssetsCount?: number;
    mediaBriefItems?: MediaBriefItem[];
    briefUrl?: string;
  }>({});
  const isTikTokContentTask = (t: TaskItem | null | undefined): boolean => {
    if (!t || !isContentTaskItem(t)) return false;
    return (
      Boolean(t.tiktokMetaJson) ||
      resolveTaskChannelKey(t.platform, enabledChannels) === "TIKTOK"
    );
  };

  const initialIsTikTokContent = isTikTokContentTask(initialMatchedTask);
  const initialIsFbContent = Boolean(
    initialMatchedTask &&
      isContentTaskItem(initialMatchedTask) &&
      !initialIsTikTokContent
  );

  const [prevDeepLinkKey, setPrevDeepLinkKey] = useState<string>(
    `${initialTaskId ?? ""}:${initialOpenChat ? "1" : "0"}`
  );
  const [openChatInitially, setOpenChatInitially] = useState<boolean>(
    Boolean(initialOpenChat && initialMatchedTask)
  );
  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    initialMatchedTask && !isContentTaskItem(initialMatchedTask)
      ? initialMatchedTask.id
      : null
  );
  const [activeTrackingParentId, setActiveTrackingParentId] = useState<
    string | null
  >(initialTrackingParent?.id ?? null);
  const [contentEditorOpen, setContentEditorOpen] = useState<boolean>(
    initialIsFbContent || Boolean(initialTrackingParent)
  );
  const [contentEditorTask, setContentEditorTask] = useState<TaskItem | null>(
    initialIsFbContent ? initialMatchedTask : null
  );
  const [contentEditorPrefill, setContentEditorPrefill] =
    useState<ContentPostPrefill | null>(() =>
      initialTrackingParent
        ? {
            platform: initialTrackingParent.platform || "Fanpage",
            taskType: initialTrackingParent.taskType,
            parentTaskId: initialTrackingParent.id,
            parentTaskLabel: `[${initialTrackingParent.code}] ${initialTrackingParent.title}`,
          }
        : null
    );
  const [quickTikTokOpen, setQuickTikTokOpen] = useState<boolean>(
    initialIsTikTokContent
  );
  const [quickTikTokTask, setQuickTikTokTask] = useState<TaskItem | null>(
    initialIsTikTokContent ? initialMatchedTask : null
  );
  const [quickTikTokPrefill, setQuickTikTokPrefill] =
    useState<TikTokEpisodePrefill | null>(null);

  const currentDeepLinkKey = `${initialTaskId ?? ""}:${initialOpenChat ? "1" : "0"}`;
  if (prevDeepLinkKey !== currentDeepLinkKey) {
    setPrevDeepLinkKey(currentDeepLinkKey);
    if (initialTaskId) {
      const target = tasks.find((t) => t.id === initialTaskId) || null;
      if (target) {
        setOpenChatInitially(Boolean(initialOpenChat));
        if (isTikTokContentTask(target)) {
          setActiveTaskId(null);
          setContentEditorOpen(false);
          setContentEditorTask(null);
          setActiveChannel("TIKTOK");
          setQuickTikTokTask(target);
          setQuickTikTokPrefill(null);
          setQuickTikTokOpen(true);
        } else if (isContentTaskItem(target)) {
          setActiveTaskId(null);
          setQuickTikTokOpen(false);
          setQuickTikTokTask(null);
          setContentEditorTask(target);
          setContentEditorPrefill(null);
          setContentEditorOpen(true);
        } else {
          setContentEditorOpen(false);
          setContentEditorTask(null);
          setQuickTikTokOpen(false);
          setQuickTikTokTask(null);
          setActiveTaskId(target.id);
        }
      }
    }
  }

  const mergedChannelSuggestions = useMemo<ProjectChannelSuggestions>(() => {
    const fromTasks = buildProjectChannelSuggestions({ tasks });
    return {
      fanpages: Array.from(
        new Set([...(baseChannelSuggestions?.fanpages ?? []), ...fromTasks.fanpages])
      ),
      tiktoks: Array.from(
        new Set([...(baseChannelSuggestions?.tiktoks ?? []), ...fromTasks.tiktoks])
      ),
      websites: Array.from(
        new Set([...(baseChannelSuggestions?.websites ?? []), ...fromTasks.websites])
      ),
      others: Array.from(
        new Set([...(baseChannelSuggestions?.others ?? []), ...fromTasks.others])
      ),
    };
  }, [baseChannelSuggestions, tasks]);

  const allContentTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.archivedAt &&
          !t.isTrackingOnly &&
          (isContentTaskItem(t) ||
            (!t.isMediaOrder &&
              t.taskType !== "ADS_CAMPAIGN" &&
              t.taskType !== "WEB_SEO"))
      ),
    [tasks]
  );

  const activeTrackingParent = useMemo(
    () =>
      activeTrackingParentId
        ? tasks.find(
            (t) => t.id === activeTrackingParentId && Boolean(t.isTrackingOnly)
          ) || null
        : null,
    [activeTrackingParentId, tasks]
  );

  const channelCounts = useMemo(() => {
    const counts: Record<ProjectChannelKey, number> = {
      FACEBOOK: 0,
      TIKTOK: 0,
      GROUP_SEEDING: 0,
      YOUTUBE: 0,
      INSTAGRAM: 0,
      THREADS: 0,
      WEBSITE: 0,
    };
    for (const t of allContentTasks) {
      const ch = resolveTaskChannelKey(t.platform, enabledChannels);
      counts[ch] += 1;
    }
    return counts;
  }, [allContentTasks, enabledChannels]);

  const groupSeedingContentTasks = useMemo(
    () =>
      allContentTasks.filter((t) =>
        isTaskInChannel(t, "GROUP_SEEDING", enabledChannels)
      ),
    [allContentTasks, enabledChannels]
  );

  const groupSummary = useMemo(() => {
    let fbAdminCount = 0;
    let fbSeedingCount = 0;
    let zaloCount = 0;
    for (const g of groupBundle.projectGroups) {
      if (g.groupType === "FB_ADMIN") fbAdminCount += 1;
      else if (g.groupType === "FB_SEEDING") fbSeedingCount += 1;
      else if (g.groupType === "ZALO") zaloCount += 1;
    }
    let publishedDispatches = 0;
    let waitingDispatches = 0;
    let pendingDispatches = 0;
    for (const d of groupBundle.dispatches) {
      if (d.status === "PUBLISHED") publishedDispatches += 1;
      else if (d.status === "WAITING_APPROVAL") waitingDispatches += 1;
      else if (d.status === "PENDING") pendingDispatches += 1;
    }
    const totalComments = groupBundle.commentLogs.reduce(
      (acc, c) => acc + c.commentCount,
      0
    );
    return {
      totalGroups: groupBundle.projectGroups.length,
      fbAdminCount,
      fbSeedingCount,
      zaloCount,
      publishedDispatches,
      waitingDispatches,
      pendingDispatches,
      totalComments,
    };
  }, [groupBundle]);

  const tiktokContentTasks = useMemo(
    () =>
      allContentTasks.filter((t) =>
        isTaskInChannel(t, "TIKTOK", enabledChannels)
      ),
    [allContentTasks, enabledChannels]
  );

  const tiktokSeriesList = useMemo(
    () => normalizeTikTokSeriesList(project.contentMatrixJson),
    [project.contentMatrixJson]
  );

  const activeChannelTasksForCalendar = useMemo(() => {
    return tasks.filter((t) => {
      if (t.archivedAt || t.isTrackingOnly) return false;
      const isMedia =
        t.isMediaOrder ||
        t.taskType === "MEDIA_IMAGE" ||
        t.taskType === "MEDIA_VIDEO";
      if (isMedia) return true;
      return isTaskInChannel(t, effectiveChannel, enabledChannels);
    });
  }, [tasks, effectiveChannel, enabledChannels]);

  const contentPostsCount = channelCounts[effectiveChannel] ?? 0;

  const mediaBriefsCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.taskType === "MEDIA_IMAGE" ||
          t.taskType === "MEDIA_VIDEO" ||
          t.isMediaOrder
      ).length,
    [tasks]
  );

  function handleSwitchChannel(nextChannel: ProjectChannelKey) {
    setActiveChannel(nextChannel);
    if (nextChannel === "TIKTOK") {
      if (
        viewMode === "MATRIX" ||
        viewMode === "GROUP_DIRECTORY" ||
        viewMode === "GROUP_DISPATCH"
      ) {
        setViewMode("TIKTOK_SERIES");
      }
    } else if (nextChannel === "GROUP_SEEDING") {
      if (viewMode === "TIKTOK_SERIES") setViewMode("MATRIX");
      if (viewMode === "TIKTOK_SCRIPTS" || viewMode === "GROUP_DIRECTORY") {
        setViewMode("GROUP_DISPATCH");
      }
    } else {
      if (viewMode === "TIKTOK_SERIES") setViewMode("MATRIX");
      if (viewMode === "TIKTOK_SCRIPTS") setViewMode("CONTENT_CALENDAR");
      if (viewMode === "GROUP_DIRECTORY" || viewMode === "GROUP_DISPATCH") {
        setViewMode("OVERVIEW");
      }
    }
  }

  async function handleToggleProjectChannel(ch: ProjectChannelKey) {
    const exists = enabledChannels.includes(ch);
    if (exists && enabledChannels.length <= 1) {
      showToast("Mỗi dự án cần giữ ít nhất 1 nền tảng đang bật.", "error");
      return;
    }
    const nextEnabled = exists
      ? enabledChannels.filter((x) => x !== ch)
      : [...enabledChannels, ch];
    setSavingChannels(true);
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          overviewJson: { enabledChannels: nextEnabled },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được danh sách nền tảng.", "error");
        return;
      }
      setProject((prev) => ({ ...prev, overviewJson: data.project.overviewJson }));
      if (!exists) {
        handleSwitchChannel(ch);
        showToast(`Đã bật không gian ${PROJECT_CHANNEL_META[ch].label}!`);
      } else {
        if (effectiveChannel === ch) {
          handleSwitchChannel(nextEnabled[0]);
        }
        showToast(`Đã ẩn không gian ${PROJECT_CHANNEL_META[ch].label}.`);
      }
    } finally {
      setSavingChannels(false);
    }
  }

  // Leader sửa thông tin / KPI dự án
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [projName, setProjName] = useState(initialProject.name);
  const [projChannels, setProjChannels] = useState(
    initialProject.channelSummary || ""
  );
  const [projKpiNote, setProjKpiNote] = useState(initialProject.kpiNote || "");
  const [projSocial, setProjSocial] = useState(
    initialProject.weeklySocialTarget || 0
  );
  const [projAds, setProjAds] = useState(initialProject.weeklyAdsTarget || 0);
  const [projImage, setProjImage] = useState(
    initialProject.weeklyImageTarget || 0
  );
  const [projVideo, setProjVideo] = useState(
    initialProject.weeklyVideoTarget || 0
  );
  const [savingProj, setSavingProj] = useState(false);

  function handleTaskUpdated(updated: TaskItem) {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    if (updated.archivedAt) {
      setArchiveSyncTick((c) => c + 1);
    }
    if (hasGroupSeedingEnabled) {
      setGroupRefreshTick((c) => c + 1);
    }
  }

  function handleTaskDeleted(deletedId: string) {
    setTasks((prev) => prev.filter((t) => t.id !== deletedId));
  }

  function handleTasksArchived(archivedIds: string[]) {
    if (archivedIds.length === 0) return;
    const idSet = new Set(archivedIds);
    setTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
    setArchivedCount((c) => c + archivedIds.length);
  }

  function handleTasksRestoredFromArchive(restoredTasks: TaskItem[]) {
    if (restoredTasks.length === 0) return;
    setTasks((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const fresh = restoredTasks.filter((t) => !existingIds.has(t.id));
      return [...fresh, ...prev];
    });
    setArchivedCount((c) => Math.max(0, c - restoredTasks.length));
  }

  async function handleAppendProjectOption(
    kind: ProjectContentOptionKind,
    rawNewValue: string
  ): Promise<boolean> {
    const cleaned = rawNewValue.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!cleaned) return false;

    const current = getProjectContentOptions(project.overviewJson);
    const list =
      kind === "ROUTES"
        ? current.routes
        : kind === "PLATFORMS"
          ? current.platforms
          : current.formats;

    if (list.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      return true;
    }

    const nextList = [...list, cleaned];
    const key =
      kind === "ROUTES"
        ? "routeOptions"
        : kind === "PLATFORMS"
          ? "platformOptions"
          : "formatOptions";

    const res = await fetch("/api/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: project.id,
        contentOptions: {
          [key]: nextList,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Không lưu được option mới cho dự án.", "error");
      return false;
    }

    setProject((prev) => ({
      ...prev,
      overviewJson: data.project.overviewJson,
    }));
    const label =
      kind === "ROUTES"
        ? "Tuyến nội dung"
        : kind === "PLATFORMS"
          ? "Nền tảng"
          : "Format";
    showToast(`Đã thêm ${label} "${cleaned}" vào dự án ${project.name}!`);
    return true;
  }

  function handleOptionsModalSaved(
    patchProject: Partial<SimpleProject>,
    appliedRenames: AppliedOptionRename[]
  ) {
    setProject((prev) => ({ ...prev, ...patchProject }));
    if (appliedRenames.length > 0) {
      const applyRenameToTask = (t: TaskItem): TaskItem => {
        let nextAngle = t.contentAngle;
        let nextPlatform = t.platform;
        let nextFormat = t.postFormat;
        let changed = false;
        for (const rn of appliedRenames) {
          if (
            rn.field === "contentAngle" &&
            nextAngle &&
            (nextAngle.toLowerCase() === rn.from.toLowerCase() ||
              (rn.from.toUpperCase() === "CASE STUDY" &&
                nextAngle.toUpperCase() === "CASE") ||
              (rn.from.toUpperCase() === "BÁN HÀNG / PR" &&
                nextAngle.toUpperCase() === "BÁN HÀNG"))
          ) {
            nextAngle = rn.to;
            changed = true;
          } else if (
            rn.field === "platform" &&
            nextPlatform.toLowerCase() === rn.from.toLowerCase()
          ) {
            nextPlatform = rn.to;
            changed = true;
          } else if (
            rn.field === "postFormat" &&
            nextFormat &&
            nextFormat.toLowerCase() === rn.from.toLowerCase()
          ) {
            nextFormat = rn.to;
            changed = true;
          }
        }
        return changed
          ? {
              ...t,
              contentAngle: nextAngle,
              platform: nextPlatform,
              postFormat: nextFormat,
            }
          : t;
      };
      setTasks((prev) => prev.map(applyRenameToTask));
      setContentEditorTask((prev) => (prev ? applyRenameToTask(prev) : prev));
      setOptionRenameBatch({ id: Date.now(), renames: appliedRenames });
    }
  }

  async function handleContentPostSaved(
    savedTask: TaskItem,
    matrixIdeaId?: string | null
  ) {
    if (savedTask.archivedAt) {
      setArchiveSyncTick((c) => c + 1);
    } else {
      setTasks((prev) => {
        const exists = prev.some((t) => t.id === savedTask.id);
        return exists
          ? prev.map((t) => (t.id === savedTask.id ? savedTask : t))
          : [savedTask, ...prev];
      });
    }
    setContentEditorTask(savedTask);

    if (matrixIdeaId) {
      const matrix = normalizeContentMatrix(project.contentMatrixJson);
      const needsLink = matrix.ideas.some(
        (i) => i.id === matrixIdeaId && i.linkedTaskId !== savedTask.id
      );
      if (needsLink) {
        const nextMatrix = {
          ...matrix,
          ideas: matrix.ideas.map((i) =>
            i.id === matrixIdeaId ? { ...i, linkedTaskId: savedTask.id } : i
          ),
        };
        const res = await fetch("/api/projects", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: project.id,
            contentMatrixJson: nextMatrix,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setProject((prev) => ({
            ...prev,
            contentMatrixJson: data.project.contentMatrixJson,
          }));
        }
      }
    }
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    setSavingProj(true);
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          name: projName,
          channelSummary: projChannels,
          kpiNote: projKpiNote,
          weeklySocialTarget: projSocial,
          weeklyAdsTarget: projAds,
          weeklyImageTarget: projImage,
          weeklyVideoTarget: projVideo,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setProject((prev) => ({ ...prev, ...data.project }));
        setEditProjectOpen(false);
        showToast("Đã cập nhật thông tin & KPI dự án.");
        router.refresh();
      } else {
        showToast(data.error || "Không cập nhật được dự án.", "error");
      }
    } finally {
      setSavingProj(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="clay-card rounded-[20px] px-3.5 py-3 sm:px-4">
        {/* HÀNG 1: Tên dự án + Nền tảng + 1 CTA chính + Menu tiện ích (⋯) gọn 1 hàng trên desktop */}
        <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0 ring-3 ring-blue-100/80 shadow-xs"
              style={{ backgroundColor: project.color }}
            />
            <h1
              title={project.name}
              className="font-display text-base sm:text-lg font-black text-slate-900 truncate max-w-[240px] sm:max-w-[280px]"
            >
              {project.name}
            </h1>

            {currentUserRole !== "LEADER" && (
              <span
                data-testid="project-user-tier-badge"
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold border shrink-0 ${
                  canManageProject
                    ? "bg-blue-50 text-blue-800 border-blue-200"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {canManageProject
                  ? "🧭 Cấp 2 • Phụ trách"
                  : "🎯 Cấp 3 • Việc được giao"}
              </span>
            )}

            <span className="hidden sm:inline-block h-4 w-px bg-slate-200" />

            {/* TẦNG 1: Bộ chuyển Kênh / Nền tảng gọn ngay trên hàng 1 */}
            <div
              data-testid="project-platform-switcher"
              className="flex flex-wrap items-center gap-1"
            >
              {enabledChannels.map((ch) => {
                const meta = PROJECT_CHANNEL_META[ch];
                const isActive = effectiveChannel === ch;
                const count = channelCounts[ch] ?? 0;
                return (
                  <button
                    key={ch}
                    type="button"
                    data-testid={`project-channel-pill-${ch}`}
                    title={meta.label}
                    onClick={() => handleSwitchChannel(ch)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                      isActive
                        ? `${meta.activeBgClass} shadow-sm`
                        : "border-slate-200/90 bg-[#F4F8FE] hover:bg-blue-50 text-slate-700"
                    }`}
                  >
                    <PlatformLogo platform={meta.defaultPlatform} size="xs" />
                    <span>{meta.shortLabel}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                        isActive
                          ? "bg-white/25 text-white"
                          : "bg-white text-slate-600 shadow-2xs"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              {canManageProject && (
                <div ref={channelMenuRef} className="relative">
                  <button
                    type="button"
                    data-testid="manage-project-channels-btn"
                    onClick={() => setChannelMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 px-2 py-1 text-[11.5px] font-bold cursor-pointer transition"
                    title="Bật / tắt nền tảng của dự án"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Kênh</span>
                  </button>

                  {channelMenuOpen && (
                    <div
                      data-testid="manage-project-channels-menu"
                      className="absolute left-0 mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-[22px] clay-popover p-2 z-40 space-y-1 text-xs"
                    >
                      <div className="px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400">
                        Bật / Tắt nền tảng của dự án
                      </div>
                      {ALL_PROJECT_CHANNELS.map((ch) => {
                        const meta = PROJECT_CHANNEL_META[ch];
                        const enabled = enabledChannels.includes(ch);
                        return (
                          <button
                            key={ch}
                            type="button"
                            data-testid={`toggle-project-channel-${ch}`}
                            disabled={savingChannels}
                            onClick={() => void handleToggleProjectChannel(ch)}
                            className={`w-full rounded-xl px-2.5 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                              enabled
                                ? "bg-blue-50/70 hover:bg-blue-100/70"
                                : "hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <PlatformLogo
                                platform={meta.defaultPlatform}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div className="font-extrabold text-slate-900 truncate">
                                  {meta.label}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {meta.description}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                enabled
                                  ? "bg-blue-600 border-blue-600 text-white"
                                  : "border-slate-300 bg-white"
                              }`}
                            >
                              {enabled && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canManageProject && (viewMode === "OVERVIEW" || viewMode === "MATRIX") && (
              <button
                type="button"
                onClick={() => {
                  if (effectiveChannel === "TIKTOK") {
                    setTiktokCreatePrefill({});
                    setViewMode("CONTENT_CALENDAR");
                    return;
                  }
                  setContentEditorTask(null);
                  setContentEditorPrefill({
                    platform:
                      PROJECT_CHANNEL_META[effectiveChannel].defaultPlatform,
                  });
                  setContentEditorOpen(true);
                }}
                className="clay-btn-ocean rounded-xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <PenLine className="w-3.5 h-3.5" />
                {effectiveChannel === "TIKTOK"
                  ? "Tạo tập TikTok"
                  : "Viết bài mới"}
              </button>
            )}

            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                data-testid="project-more-menu-btn"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-label="Tiện ích dự án"
                title="Tiện ích dự án (Order, Link tổng, Tài nguyên, Sửa KPI)"
                className="clay-pill rounded-xl hover:bg-blue-50/60 text-slate-700 px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
              >
                <MoreHorizontal className="w-4 h-4 text-blue-600" />
                <span className="hidden sm:inline">Tiện ích</span>
              </button>

              {moreMenuOpen && (
                <div
                  data-testid="project-more-menu"
                  className="absolute right-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-[22px] clay-popover p-2 z-40 space-y-1 text-xs"
                >
                  {(project.description || project.kpiNote || membersLabel.length > 0) && (
                    <div className="px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-100 space-y-1 mb-1">
                      {project.description && (
                        <p className="text-[11px] text-slate-600 line-clamp-2">
                          {project.description}
                        </p>
                      )}
                      {project.kpiNote && (
                        <div className="text-[11px] font-bold text-blue-800">
                          KPI: {project.kpiNote}
                        </div>
                      )}
                      {membersLabel.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          Phụ trách dự án (Cấp 2):{" "}
                          <strong className="text-slate-800">
                            {membersLabel.join(", ")}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setMatrixDefaults(
                        canManageProject
                          ? {}
                          : { taskType: "MEDIA_IMAGE" }
                      );
                      setCreateOpen(true);
                    }}
                    className="w-full rounded-xl px-2.5 py-2 text-left font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-blue-600" />
                    {canManageProject
                      ? "Order / Giao việc mới"
                      : "Order (Des / Edit)"}
                  </button>

                  {project.masterResourceUrl && (
                    <a
                      href={project.masterResourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMoreMenuOpen(false)}
                      className="w-full rounded-xl px-2.5 py-2 text-left font-semibold text-blue-800 hover:bg-blue-50 flex items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Link2 className="w-3.5 h-3.5" />
                        Link Tổng Dự Án
                      </span>
                      <ExternalLink className="w-3 h-3 opacity-70" />
                    </a>
                  )}

                  <Link
                    href={`/resources?projectId=${project.id}`}
                    onClick={() => setMoreMenuOpen(false)}
                    className="w-full rounded-xl px-2.5 py-2 text-left font-semibold text-amber-900 hover:bg-amber-50 flex items-center gap-2"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                    Kho Tài Nguyên Dự Án
                  </Link>

                  {currentUserRole === "LEADER" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setEditProjectOpen((v) => !v);
                      }}
                      className="w-full rounded-xl px-2.5 py-2 text-left font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                    >
                      <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                      {editProjectOpen ? "Đóng form Sửa KPI" : "Sửa KPI & Thông tin dự án"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Form sửa KPI Dự án (Leader Only) */}
        {editProjectOpen && currentUserRole === "LEADER" && (
          <form
            onSubmit={handleSaveProject}
            className="mt-4 pt-4 border-t border-slate-200 bg-slate-50 rounded-xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên dự án
                </label>
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kênh triển khai
                </label>
                <input
                  type="text"
                  value={projChannels}
                  onChange={(e) => setProjChannels(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú KPI
                </label>
                <input
                  type="text"
                  value={projKpiNote}
                  onChange={(e) => setProjKpiNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  KPI Social/tuần
                </label>
                <input
                  type="number"
                  min={0}
                  value={projSocial}
                  onChange={(e) => setProjSocial(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  KPI Ads/tuần
                </label>
                <input
                  type="number"
                  min={0}
                  value={projAds}
                  onChange={(e) => setProjAds(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  KPI Ảnh/tuần
                </label>
                <input
                  type="number"
                  min={0}
                  value={projImage}
                  onChange={(e) => setProjImage(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  KPI Video/tuần
                </label>
                <input
                  type="number"
                  min={0}
                  value={projVideo}
                  onChange={(e) => setProjVideo(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditProjectOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={savingProj}
                className="rounded-xl bg-blue-600 text-white px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                {savingProj ? "Đang lưu..." : "Lưu KPI"}
              </button>
            </div>
          </form>
        )}

        {/* HÀNG 2: Các Tab làm việc (Clay Pill Track) */}
        <div className="mt-2.5 pt-2 border-t border-slate-100/90 relative">
          <div className="flex sm:inline-flex sm:flex-wrap max-w-full items-center overflow-x-auto sm:overflow-visible no-scrollbar rounded-xl bg-[#EEF4FC] p-1 pr-7 sm:pr-1 gap-0.5 shadow-[inset_0_1px_3px_rgba(15,23,42,0.05)]">
            <button
              type="button"
              data-testid="project-tab-overview"
              onClick={() => setViewMode("OVERVIEW")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                viewMode === "OVERVIEW"
                  ? "clay-nav-active font-extrabold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Tổng quan
            </button>

            {effectiveChannel === "TIKTOK" ? (
              <>
                <button
                  type="button"
                  data-testid="project-tab-tiktok-series"
                  onClick={() => setViewMode("TIKTOK_SERIES")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "TIKTOK_SERIES"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Danh sách Series ({tiktokSeriesList.length})
                </button>
                <button
                  type="button"
                  data-testid="project-tab-tiktok-plan"
                  onClick={() => setViewMode("CONTENT_CALENDAR")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "CONTENT_CALENDAR"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <TableProperties className="w-3.5 h-3.5" />
                  Kế hoạch nội dung ({contentPostsCount})
                </button>
                <button
                  type="button"
                  data-testid="project-tab-tiktok-scripts"
                  onClick={() => setViewMode("TIKTOK_SCRIPTS")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "TIKTOK_SCRIPTS"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Kịch bản chi tiết
                </button>
              </>
            ) : effectiveChannel === "GROUP_SEEDING" ? (
              <>
                <button
                  type="button"
                  data-testid="project-tab-matrix"
                  onClick={() => setViewMode("MATRIX")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "MATRIX"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Matrix Content
                </button>
                <button
                  type="button"
                  data-testid="project-tab-content-detail"
                  onClick={() => setViewMode("CONTENT_CALENDAR")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "CONTENT_CALENDAR"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <TableProperties className="w-3.5 h-3.5" />
                  Nội dung chi tiết ({contentPostsCount})
                </button>
                <button
                  type="button"
                  data-testid="project-tab-group-matrix"
                  onClick={() => setViewMode("GROUP_DISPATCH")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "GROUP_DISPATCH" ||
                    viewMode === "GROUP_DIRECTORY"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Bảng Đăng Group ({groupBundle.projectGroups.length})
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="project-tab-matrix"
                  onClick={() => setViewMode("MATRIX")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "MATRIX"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Matrix Content
                </button>
                <button
                  type="button"
                  data-testid="project-tab-content-detail"
                  onClick={() => setViewMode("CONTENT_CALENDAR")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                    viewMode === "CONTENT_CALENDAR"
                      ? "clay-nav-active font-extrabold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <TableProperties className="w-3.5 h-3.5" />
                  Nội dung chi tiết ({contentPostsCount})
                </button>
              </>
            )}

            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-4 w-px bg-blue-200 mx-0.5 shrink-0"
            />
            <button
              type="button"
              onClick={() => setViewMode("CALENDAR")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                viewMode === "CALENDAR"
                  ? "clay-nav-active font-extrabold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Lịch Đăng Bài
            </button>
            <button
              type="button"
              onClick={() => setViewMode("MEDIA_BRIEF")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition ${
                viewMode === "MEDIA_BRIEF"
                  ? "clay-nav-active font-extrabold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Brief Media ({mediaBriefsCount})
            </button>
          </div>
          <div
            aria-hidden="true"
            className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white via-white/80 to-transparent rounded-r-xl"
          />
        </div>
      </div>

      {/* Thanh liên kết Phiếu giao việc (khi nhảy từ Task giao việc sang Nội dung chi tiết để viết bài) */}
      {activeTrackingParent && (
        <div
          data-testid="project-tracking-parent-banner"
          className="rounded-2xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-950"
        >
          {(() => {
            const linkedPosts = allContentTasks.filter(
              (t) => t.parentTaskId === activeTrackingParent.id
            );
            const approvedLinked = linkedPosts.filter(
              (t) =>
                t.status === "APPROVED_FINAL" ||
                t.status === "PUBLISHED" ||
                t.status === "DONE"
            ).length;
            return (
              <>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-[11px] font-black rounded bg-indigo-600 text-white px-2 py-0.5 shrink-0">
                    {activeTrackingParent.code}
                  </span>
                  <span className="font-bold truncate max-w-[320px]">
                    Đang viết bài cho phiếu: {activeTrackingParent.title}
                  </span>
                  <span className="rounded-full bg-white border border-indigo-200 px-2 py-0.5 text-[11px] font-extrabold text-indigo-800">
                    Tiến độ: {linkedPosts.length}
                    {activeTrackingParent.quantity > 1
                      ? `/${activeTrackingParent.quantity}`
                      : ""}{" "}
                    bài ({approvedLinked} đã duyệt)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setContentEditorTask(null);
                      setContentEditorPrefill({
                        platform:
                          activeTrackingParent.platform ||
                          PROJECT_CHANNEL_META[effectiveChannel].defaultPlatform,
                        taskType: activeTrackingParent.taskType,
                        parentTaskId: activeTrackingParent.id,
                        parentTaskLabel: `[${activeTrackingParent.code}] ${activeTrackingParent.title}`,
                      });
                      setContentEditorOpen(true);
                    }}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 text-[11.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <PenLine className="w-3 h-3" />
                    + Viết bài cho phiếu này
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTrackingParentId(null)}
                    className="rounded-lg px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* View: Brief Media (Brief Ảnh / Brief Video — ẩn Đơn Ngoài Team vì xử lý tập trung ở /media-orders) */}
      {viewMode === "MEDIA_BRIEF" && (
        <MediaBriefBoard
          tasks={tasks}
          projects={allAccessibleProjects}
          defaultProjectId={project.id}
          users={users}
          capacity={capacity}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          hideOutsideTeamTab
          onSelectTask={(taskId) => setActiveTaskId(taskId)}
          onTaskCreated={(createdTask) =>
            setTasks((prev) => [createdTask, ...prev])
          }
          onTaskUpdated={handleTaskUpdated}
          onTaskDeleted={handleTaskDeleted}
          onOpenCreateModal={(kind, videoKind, outsideDepartment) => {
            setMatrixDefaults({
              taskType: kind,
              orderMode: "MEDIA",
              videoKind,
              outsideDepartment: Boolean(outsideDepartment),
            });
            setCreateOpen(true);
          }}
        />
      )}

      {/* View 3: Lịch Đăng Bài dạng Lịch Tháng / Tuần */}
      {viewMode === "CALENDAR" && (
        <ProjectPublishCalendarPanel
          tasks={tasks.filter((t) => !t.archivedAt && !t.isTrackingOnly)}
          channelSuggestions={mergedChannelSuggestions}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          onTaskUpdated={handleTaskUpdated}
          onTaskDeleted={handleTaskDeleted}
          onOpenContentPost={(post) => {
            if (isTikTokContentTask(post)) {
              setQuickTikTokTask(post);
              setQuickTikTokPrefill(null);
              setQuickTikTokOpen(true);
              return;
            }
            setContentEditorTask(post);
            setContentEditorPrefill(null);
            setContentEditorOpen(true);
          }}
          onOpenTaskDrawer={(task) => setActiveTaskId(task.id)}
          onCreatePostForDate={(dateStr) => {
            if (effectiveChannel === "TIKTOK") {
              setQuickTikTokTask(null);
              setQuickTikTokPrefill({ publishDate: dateStr });
              setQuickTikTokOpen(true);
              return;
            }
            setContentEditorTask(null);
            setContentEditorPrefill({
              publishDate: dateStr,
              platform: PROJECT_CHANNEL_META[effectiveChannel].defaultPlatform,
            });
            setContentEditorOpen(true);
          }}
        />
      )}

      {/* View 0: Tổng quan về dự án (Lõi chung + Chiến lược theo nền tảng đang chọn) */}
      {viewMode === "OVERVIEW" && (
        <ProjectContentOverviewPanel
          project={project}
          tasks={tasks}
          membersLabel={membersLabel}
          activeChannel={effectiveChannel}
          enabledChannels={enabledChannels}
          tiktokSeriesCount={tiktokSeriesList.length}
          groupSummary={
            effectiveChannel === "GROUP_SEEDING" ? groupSummary : undefined
          }
          onProjectUpdated={(updated) =>
            setProject((prev) => ({ ...prev, ...updated }))
          }
          onJumpTab={(nextTab) => setViewMode(nextTab)}
          onNewPost={() => {
            if (effectiveChannel === "TIKTOK") {
              setTiktokCreatePrefill({});
              setViewMode("CONTENT_CALENDAR");
              return;
            }
            setContentEditorTask(null);
            setContentEditorPrefill({
              platform: PROJECT_CHANNEL_META[effectiveChannel].defaultPlatform,
            });
            setContentEditorOpen(true);
          }}
          onOpenOptionsModal={(tab) => setOptionsModalTab(tab)}
        />
      )}

      {/* View TikTok Tab 2: Danh sách Series */}
      {effectiveChannel === "TIKTOK" && viewMode === "TIKTOK_SERIES" && (
        <TikTokSeriesPanel
          project={project}
          tiktokTasks={tiktokContentTasks}
          onProjectUpdated={(updated) =>
            setProject((prev) => ({ ...prev, ...updated }))
          }
          onCreateEpisodeForSeries={(series) => {
            setTiktokSeriesFilter(series.id);
            setTiktokCreatePrefill({
              seriesId: series.id,
              industries: [...series.industries],
              episodeNumber: getNextEpisodeNumberForSeries(
                tiktokContentTasks,
                series.id
              ),
            });
            setViewMode("CONTENT_CALENDAR");
          }}
          onJumpToSeriesEpisodes={(seriesId) => {
            setTiktokSeriesFilter(seriesId);
            setViewMode("CONTENT_CALENDAR");
          }}
        />
      )}

      {/* View TikTok Tab 3: Kế hoạch nội dung TikTok (gọn 9 cột) */}
      {effectiveChannel === "TIKTOK" && viewMode === "CONTENT_CALENDAR" && (
        <TikTokContentPlanPanel
          project={project}
          tiktokTasks={tiktokContentTasks}
          archivedCount={archivedCount}
          archiveSyncTick={archiveSyncTick}
          onArchivedCountSync={setArchivedCount}
          users={users}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          initialSeriesFilter={tiktokSeriesFilter}
          createPrefill={tiktokCreatePrefill}
          onConsumeCreatePrefill={() => setTiktokCreatePrefill(null)}
          onTaskUpdated={handleTaskUpdated}
          onTaskDeleted={handleTaskDeleted}
          onTasksArchived={handleTasksArchived}
          onTasksRestoredFromArchive={handleTasksRestoredFromArchive}
          onTasksAdded={(added) => setTasks((prev) => [...added, ...prev])}
          onOpenScriptsMultiSheet={(taskIds) => {
            setOpenScriptSheetIds((prev) => {
              const merged = Array.from(new Set([...taskIds, ...prev]));
              return merged.slice(0, 12);
            });
            setViewMode("TIKTOK_SCRIPTS");
          }}
          onRequestVideoOrder={(sourceTask, briefItem) => {
            setMatrixDefaults({
              title: `[Quay TikTok · ${sourceTask.code}] ${sourceTask.title}`,
              taskType: "MEDIA_VIDEO",
              orderMode: "MEDIA",
              videoKind:
                briefItem.videoKind === "EDIT_ONLY"
                  ? "EDIT_ONLY"
                  : "SHOOT_AND_EDIT",
              pillar: sourceTask.contentPillar || undefined,
              parentTaskId: sourceTask.id,
              parentLabel: `${sourceTask.code} — ${sourceTask.title}`,
              mediaBriefItems: [briefItem],
            });
            setCreateOpen(true);
          }}
        />
      )}

      {/* View TikTok Tab 4: Kịch bản chi tiết Multi-sheet */}
      {effectiveChannel === "TIKTOK" && viewMode === "TIKTOK_SCRIPTS" && (
        <TikTokScriptsWorkspace
          project={project}
          tiktokTasks={tiktokContentTasks}
          openSheetTaskIds={openScriptSheetIds}
          onChangeOpenSheetTaskIds={setOpenScriptSheetIds}
          onTaskUpdated={handleTaskUpdated}
          onProjectOverviewUpdated={(nextOverviewJson) => {
            setProject((prev) => ({
              ...prev,
              overviewJson: nextOverviewJson,
            }));
          }}
          onOrderFromGoogleSheet={(sheet) => {
            setMatrixDefaults({
              title: `[Quay TikTok] ${sheet.title}`,
              taskType: "MEDIA_VIDEO",
              orderMode: "MEDIA",
              videoKind: "SHOOT_AND_EDIT",
              briefUrl: sheet.url,
            });
            setCreateOpen(true);
          }}
          onCreateNewEpisode={() => {
            setTiktokCreatePrefill({});
            setViewMode("CONTENT_CALENDAR");
          }}
          onBatchOrderVideoShoot={(sourceTasks, briefItems) => {
            const first = sourceTasks[0];
            setMatrixDefaults({
              title:
                sourceTasks.length === 1 && first
                  ? `[Quay TikTok · ${first.code}] ${first.title}`
                  : `[Quay gộp ${sourceTasks.length} tập TikTok] ${project.name}`,
              taskType: "MEDIA_VIDEO",
              orderMode: "MEDIA",
              videoKind:
                briefItems[0]?.videoKind === "EDIT_ONLY"
                  ? "EDIT_ONLY"
                  : "SHOOT_AND_EDIT",
              parentTaskId: first?.id,
              parentLabel:
                sourceTasks.length === 1 && first
                  ? `${first.code} — ${first.title}`
                  : `${sourceTasks.length} tập TikTok`,
              mediaBriefItems: briefItems,
            });
            setCreateOpen(true);
          }}
        />
      )}

      {/* View Group & Seeding: Bảng Đăng Group */}
      {effectiveChannel === "GROUP_SEEDING" &&
        (viewMode === "GROUP_DISPATCH" || viewMode === "GROUP_DIRECTORY") && (
          <GroupSeedingMatrixPanel
            projectId={project.id}
            groups={groupBundle.projectGroups}
            sharedGroups={groupBundle.sharedGroups}
            posts={groupSeedingContentTasks}
            allProjectTasks={tasks}
            dispatches={groupBundle.dispatches}
            commentLogs={groupBundle.commentLogs}
            commentTemplatesByColumn={groupBundle.commentTemplatesByColumn}
            users={users}
            currentUserId={currentUserId}
            loading={!groupBundleLoaded}
            onBundleChange={(next) => {
              setGroupBundle(next);
              setGroupBundleLoaded(true);
            }}
            onOpenCreatePost={() => {
              setContentEditorTask(null);
              setContentEditorPrefill({
                platform: PROJECT_CHANNEL_META.GROUP_SEEDING.defaultPlatform,
              });
              setContentEditorOpen(true);
            }}
            onOpenPostEditor={(tid) => {
              const found = tasks.find((t) => t.id === tid);
              if (found) {
                setContentEditorTask(found);
                setContentEditorPrefill(null);
                setContentEditorOpen(true);
              }
            }}
            onTaskCreated={(newTask) => {
              setTasks((prev) => [newTask, ...prev]);
            }}
            onOpenPullFromProjects={() => setPullToGroupOpen(true)}
          />
        )}

      {/* View 4: Matrix Content (Facebook & các nền tảng khác) */}
      {effectiveChannel !== "TIKTOK" && viewMode === "MATRIX" && (
        <ProjectContentMatrixPanel
          project={project}
          tasks={activeChannelTasksForCalendar}
          activeChannel={effectiveChannel}
          onProjectUpdated={(updated) =>
            setProject((prev) => ({ ...prev, ...updated }))
          }
          onCreatePostFromIdea={(prefill) => {
            setContentEditorTask(null);
            setContentEditorPrefill({
              ...prefill,
              platform: PROJECT_CHANNEL_META[effectiveChannel].defaultPlatform,
            });
            setContentEditorOpen(true);
          }}
          onOpenExistingPost={(linkedTask) => {
            setContentEditorTask(linkedTask);
            setContentEditorPrefill(null);
            setContentEditorOpen(true);
          }}
          onAddProjectOption={handleAppendProjectOption}
          onOpenOptionsModal={(tab) => setOptionsModalTab(tab)}
        />
      )}

      {/* View 4B: Nội dung chi tiết (Facebook, Group & Seeding và các nền tảng khác) */}
      {effectiveChannel !== "TIKTOK" && viewMode === "CONTENT_CALENDAR" && (
        <ProjectContentCalendarPanel
          project={project}
          tasks={activeChannelTasksForCalendar}
          activeChannel={effectiveChannel}
          enabledChannels={enabledChannels}
          archivedCount={archivedCount}
          archiveSyncTick={archiveSyncTick}
          onArchivedCountSync={setArchivedCount}
          users={users}
          channelSuggestions={mergedChannelSuggestions}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          onOpenTaskDrawer={(taskId) => setActiveTaskId(taskId)}
          onOpenEditor={(targetTask) => {
            setContentEditorTask(targetTask);
            setContentEditorPrefill(
              targetTask
                ? null
                : {
                    platform:
                      PROJECT_CHANNEL_META[effectiveChannel].defaultPlatform,
                  }
            );
            setContentEditorOpen(true);
          }}
          onTaskUpdated={handleTaskUpdated}
          onTaskDeleted={handleTaskDeleted}
          onTasksArchived={handleTasksArchived}
          onTasksRestoredFromArchive={handleTasksRestoredFromArchive}
          onTasksAdded={(added) =>
            setTasks((prev) => [...added, ...prev])
          }
          onTasksReordered={(orderMap) =>
            setTasks((prev) =>
              prev.map((t) =>
                Object.prototype.hasOwnProperty.call(orderMap, t.id)
                  ? { ...t, sortOrder: orderMap[t.id] }
                  : t
              )
            )
          }
          onRequestMediaOrder={(sourceTask) => {
            const isVid =
              (sourceTask.postFormat || "").toLowerCase().includes("video") ||
              (sourceTask.postFormat || "").toLowerCase().includes("reel");
            setMatrixDefaults({
              title: `[Media cho ${sourceTask.code}] ${sourceTask.title}`,
              taskType: isVid ? "MEDIA_VIDEO" : "MEDIA_IMAGE",
              orderMode: "MEDIA",
              pillar: sourceTask.contentPillar || undefined,
              parentTaskId: sourceTask.id,
              parentLabel: `${sourceTask.code} — ${sourceTask.title}`,
              parentAssetsCount: sourceTask.assets?.length || 0,
            });
            setCreateOpen(true);
          }}
          onAddProjectOption={handleAppendProjectOption}
          onOpenOptionsModal={(tab) => setOptionsModalTab(tab)}
          onForwardToGroup={(targetTask) => setPushToGroupTask(targetTask)}
          onOpenPullFromProjects={
            effectiveChannel === "GROUP_SEEDING"
              ? () => setPullToGroupOpen(true)
              : undefined
          }
        />
      )}

      <CreateTaskModal
        key={`${project.id}-${matrixDefaults.pillar || ""}-${matrixDefaults.week || 0}-${matrixDefaults.title || ""}-${matrixDefaults.taskType || ""}-${matrixDefaults.orderMode || ""}-${matrixDefaults.videoKind || ""}-${matrixDefaults.outsideDepartment ? "ext" : "int"}-${matrixDefaults.parentTaskId || ""}-${matrixDefaults.mediaBriefItems?.length || 0}-${matrixDefaults.briefUrl || ""}`}
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setMatrixDefaults({});
        }}
        projects={allAccessibleProjects}
        users={users}
        initialCapacity={capacity}
        channelSuggestions={mergedChannelSuggestions}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        leadProjectIds={currentUserLeadProjectIds}
        defaultAssigneeId={
          matrixDefaults.orderMode === "MEDIA" ? undefined : currentUserId
        }
        defaultProjectId={project.id}
        defaultContentPillar={matrixDefaults.pillar}
        defaultCampaignWeek={matrixDefaults.week}
        defaultTitle={matrixDefaults.title}
        defaultTaskType={matrixDefaults.taskType}
        defaultOrderMode={matrixDefaults.orderMode}
        defaultVideoKind={matrixDefaults.videoKind}
        defaultOutsideDepartment={matrixDefaults.outsideDepartment}
        defaultParentTaskId={matrixDefaults.parentTaskId}
        defaultParentLabel={matrixDefaults.parentLabel}
        defaultParentAssetsCount={matrixDefaults.parentAssetsCount}
        defaultMediaBriefItems={matrixDefaults.mediaBriefItems}
        defaultBriefUrl={matrixDefaults.briefUrl}
        onCreated={(newTask) => {
          if (newTask.project.id === project.id) {
            setTasks((prev) => [newTask, ...prev]);
          }
        }}
      />

      <ContentPostEditorModal
        open={contentEditorOpen}
        onClose={() => {
          setContentEditorOpen(false);
          setContentEditorTask(null);
          setContentEditorPrefill(null);
          setOpenChatInitially(false);
        }}
        project={project}
        users={users}
        channelSuggestions={mergedChannelSuggestions}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        task={contentEditorTask}
        prefill={contentEditorPrefill}
        initialRightTab={openChatInitially ? "CHAT" : undefined}
        aiConfig={aiConfig}
        onOpenAiSettings={
          currentUserRole === "LEADER"
            ? () => setAiModalTab("GEMINI")
            : undefined
        }
        onOpenStandardsModal={
          currentUserRole === "LEADER"
            ? () => setAiModalTab("STANDARDS")
            : undefined
        }
        onAiChecked={(checkedTaskId, result) => {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === checkedTaskId
                ? {
                    ...t,
                    lastAiQcJson: result,
                    lastAiQcAt: result.meta.checkedAt,
                  }
                : t
            )
          );
        }}
        onAddProjectOption={handleAppendProjectOption}
        onOpenOptionsModal={(tab) => setOptionsModalTab(tab)}
        optionRenameBatch={optionRenameBatch}
        onForwardToGroup={(targetTask) => setPushToGroupTask(targetTask)}
        onSaved={handleContentPostSaved}
      />

      <ProjectContentOptionsModal
        open={optionsModalTab !== null}
        project={project}
        initialTab={optionsModalTab ?? "ROUTES"}
        onClose={() => setOptionsModalTab(null)}
        onSaved={handleOptionsModalSaved}
      />

      {currentUserRole === "LEADER" && (
        <AiAndStandardsModal
          open={aiModalTab !== null}
          initialTab={aiModalTab ?? "STANDARDS"}
          initialConfig={aiConfig}
          projects={allAccessibleProjects}
          onClose={() => setAiModalTab(null)}
          onConfigSaved={(next) => setAiConfig(next)}
          onStandardsChanged={(activeStandardsCount, includeDefaultQc) =>
            setAiConfig((prev) => ({
              ...prev,
              activeStandardsCount,
              includeDefaultQc,
            }))
          }
        />
      )}

      <TikTokEpisodeModal
        open={quickTikTokOpen}
        project={project}
        seriesList={tiktokSeriesList}
        allTikTokTasks={tiktokContentTasks}
        users={users}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        task={quickTikTokTask}
        prefill={quickTikTokPrefill}
        onClose={() => {
          setQuickTikTokOpen(false);
          setQuickTikTokTask(null);
          setQuickTikTokPrefill(null);
        }}
        onSaved={(savedTask, isNew) => {
          if (isNew) {
            setTasks((prev) => [savedTask, ...prev]);
          } else {
            handleTaskUpdated(savedTask);
          }
        }}
        onOpenInMultiSheet={(tid) => {
          setOpenScriptSheetIds((prev) =>
            Array.from(new Set([tid, ...prev])).slice(0, 12)
          );
          setActiveChannel("TIKTOK");
          setViewMode("TIKTOK_SCRIPTS");
        }}
        onOrderVideoShoot={(sourceTask, briefItem) => {
          setQuickTikTokOpen(false);
          setMatrixDefaults({
            title: `[Quay TikTok · ${sourceTask.code}] ${sourceTask.title}`,
            taskType: "MEDIA_VIDEO",
            orderMode: "MEDIA",
            videoKind:
              briefItem.videoKind === "EDIT_ONLY"
                ? "EDIT_ONLY"
                : "SHOOT_AND_EDIT",
            pillar: sourceTask.contentPillar || undefined,
            parentTaskId: sourceTask.id,
            parentLabel: `${sourceTask.code} — ${sourceTask.title}`,
            mediaBriefItems: [briefItem],
          });
          setCreateOpen(true);
        }}
      />

      <TaskDrawer
        taskId={activeTaskId}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        initialTab={openChatInitially ? "CHAT" : undefined}
        onClose={() => {
          setActiveTaskId(null);
          setOpenChatInitially(false);
        }}
        onUpdated={handleTaskUpdated}
        onDeleted={handleTaskDeleted}
        onDuplicated={(dup) => {
          if (dup.project.id === project.id) {
            setTasks((prev) => [dup, ...prev]);
          }
        }}
      />

      <PushPostToGroupModal
        open={Boolean(pushToGroupTask)}
        onClose={() => setPushToGroupTask(null)}
        sourceTask={pushToGroupTask}
        currentProjectId={project.id}
        projects={allAccessibleProjects}
        onForwarded={({ createdTasks, enabledGroupChannelProjectIds }) => {
          const localCreated = createdTasks.filter(
            (c) => c.project.id === project.id
          );
          if (localCreated.length > 0) {
            setTasks((prev) => {
              const existing = new Set(prev.map((t) => t.id));
              const fresh = localCreated.filter((c) => !existing.has(c.id));
              return fresh.length > 0 ? [...fresh, ...prev] : prev;
            });
            setGroupRefreshTick((n) => n + 1);
          }
          if (enabledGroupChannelProjectIds.includes(project.id)) {
            setProject((prev) => {
              const prevObj =
                prev.overviewJson &&
                typeof prev.overviewJson === "object" &&
                !Array.isArray(prev.overviewJson)
                  ? (prev.overviewJson as Record<string, unknown>)
                  : {};
              const nextChannels = Array.from(
                new Set([
                  ...getProjectEnabledChannels(prev.overviewJson),
                  "GROUP_SEEDING",
                ])
              );
              return {
                ...prev,
                overviewJson: {
                  ...prevObj,
                  enabledChannels: nextChannels,
                },
              };
            });
          }
        }}
      />

      <PullPostsToGroupModal
        open={pullToGroupOpen}
        onClose={() => setPullToGroupOpen(false)}
        targetProject={{
          id: project.id,
          name: project.name,
          color: project.color,
        }}
        projects={allAccessibleProjects}
        onImported={(createdTasks) => {
          if (createdTasks.length > 0) {
            setTasks((prev) => {
              const existing = new Set(prev.map((t) => t.id));
              const fresh = createdTasks.filter((c) => !existing.has(c.id));
              return fresh.length > 0 ? [...fresh, ...prev] : prev;
            });
            setGroupRefreshTick((n) => n + 1);
          }
        }}
      />
    </div>
  );
}
