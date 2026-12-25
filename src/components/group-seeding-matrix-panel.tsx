"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flame,
  FolderPlus,
  Image as ImageIcon,
  Link2,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  PenLine,
  Play,
  Plus,
  Search,
  Sparkles,
  Table2,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { ConfirmDeleteModal } from "@/components/confirm-delete-modal";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import {
  GroupBulkImportModal,
  GroupEditorModal,
  GroupSharedPickerModal,
} from "@/components/group-manage-modals";
import {
  GroupMatrixCellDrawer,
  type MatrixPostColumn,
  type SeedingRunnerControls,
} from "@/components/group-matrix-cell-drawer";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import { getVnDateString } from "@/lib/dates";
import {
  DISPATCH_STATUS_META,
  GROUP_HEALTH_META,
  GROUP_RULE_META,
  GROUP_TYPE_META,
  SAMPLE_COMMUNITY_GROUPS,
  formatGroupPostRecency,
  formatMemberCount,
  type CommunityGroupHealthValue,
  type CommunityGroupItem,
  type CommunityGroupRuleValue,
  type CommunityGroupTypeValue,
  type GroupCommentLogItem,
  type GroupDispatchDeliverable,
  type GroupDispatchItem,
  type GroupDispatchStatusValue,
  type GroupSeedingBundle,
} from "@/lib/group-seeding";
import type { SimpleUser, TaskItem } from "@/types/crm";

interface GroupSeedingMatrixPanelProps {
  projectId: string;
  groups: CommunityGroupItem[];
  sharedGroups: CommunityGroupItem[];
  posts: TaskItem[];
  allProjectTasks: TaskItem[];
  dispatches: GroupDispatchItem[];
  commentLogs: GroupCommentLogItem[];
  commentTemplatesByColumn?: Record<string, string[]>;
  users: SimpleUser[];
  currentUserId: string;
  loading?: boolean;
  onBundleChange: (bundle: GroupSeedingBundle) => void;
  onOpenCreatePost: () => void;
  onOpenPostEditor: (taskId: string) => void;
  onTaskCreated: (task: TaskItem) => void;
  onOpenPullFromProjects?: () => void;
}

export function GroupSeedingMatrixPanel({
  projectId,
  groups,
  sharedGroups,
  posts,
  allProjectTasks,
  dispatches,
  commentLogs,
  commentTemplatesByColumn = {},
  users,
  currentUserId,
  loading = false,
  onBundleChange,
  onOpenCreatePost,
  onOpenPostEditor,
  onTaskCreated,
  onOpenPullFromProjects,
}: GroupSeedingMatrixPanelProps) {
  const { showToast } = useToast();

  // Toàn màn hình & bộ lọc tinh gọn (chỉ 1 thanh công cụ duy nhất)
  const [fullscreen, setFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | CommunityGroupTypeValue>(
    "ALL"
  );
  const [healthFilter, setHealthFilter] = useState<
    "ALL" | CommunityGroupHealthValue
  >("ALL");
  const [ruleFilter, setRuleFilter] = useState<
    "ALL" | "OPEN" | "APPROVAL_REQUIRED" | "OTHER"
  >("ALL");
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});
  const [dispatchFilter, setDispatchFilter] = useState<
    "ALL" | "UNPOSTED" | "WAITING"
  >("ALL");
  const [unpostedColKey, setUnpostedColKey] = useState<string>("ANY");

  // Menu gọn "+ Group ▾"
  const [addGroupMenuOpen, setAddGroupMenuOpen] = useState(false);
  const addGroupMenuRef = useRef<HTMLDivElement | null>(null);

  // Modals quản lý Group ngay tại chỗ (không chuyển tab!)
  const [groupEditorState, setGroupEditorState] = useState<{
    open: boolean;
    group: CommunityGroupItem | null;
  }>({ open: false, group: null });
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [sharedPickerOpen, setSharedPickerOpen] = useState(false);
  const [removeGroupIds, setRemoveGroupIds] = useState<string[] | null>(null);
  const [removingGroups, setRemovingGroups] = useState(false);
  const [seedingSamples, setSeedingSamples] = useState(false);

  // Chọn hàng Group (chỉ hiện thanh hàng loạt khi tick >= 1 dòng)
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [bulkColKey, setBulkColKey] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Dán link bài đã đăng 2 chạm ngay trong ô (không cần mở Drawer!)
  const [inlineLinkCell, setInlineLinkCell] = useState<{
    cellKey: string;
    groupId: string;
    col: MatrixPostColumn;
    value: string;
  } | null>(null);

  // Popover ghi nhận Cmt Seeding 2 chạm ngay tại hàng Group
  const [cmtPopover, setCmtPopover] = useState<{
    group: CommunityGroupItem;
    top: number;
    left: number;
  } | null>(null);
  const [quickCmtCount, setQuickCmtCount] = useState("5");
  const [quickCmtNote, setQuickCmtNote] = useState("");
  const [savingQuickCmt, setSavingQuickCmt] = useState(false);

  // Thêm nhanh 1 Group ở chân bảng & 1 cột bài ở cuối bảng
  const [quickGroupName, setQuickGroupName] = useState("");
  const [quickGroupType, setQuickGroupType] =
    useState<CommunityGroupTypeValue>("FB_SEEDING");
  const [quickGroupRule, setQuickGroupRule] =
    useState<CommunityGroupRuleValue>("APPROVAL_REQUIRED");
  const [addingQuickGroup, setAddingQuickGroup] = useState(false);

  const [quickColOpen, setQuickColOpen] = useState(false);
  const [quickColTitle, setQuickColTitle] = useState("");
  const [addingQuickCol, setAddingQuickCol] = useState(false);

  // Side Drawer chi tiết 1 ô (chỉ mở khi cần sửa mở bài riêng, xem ấn phẩm, ghi nick, log cmt theo bài)
  const [activeCell, setActiveCell] = useState<{
    groupId: string;
    columnKey: string;
  } | null>(null);

  // Chế độ Chạy Seeding liên tục (Lưu & tự nhảy sang Group kế tiếp)
  const [runnerState, setRunnerState] = useState<{
    mode: "SEED_POST" | "REVIEW_WAITING";
    title: string;
    queue: Array<{ groupId: string; columnKey: string }>;
    currentIndex: number;
    savedByIndex: Record<number, GroupDispatchStatusValue>;
    skippedIndices: number[];
    isCompleted: boolean;
    stickyAccount: string;
    stickyPicId: string;
  } | null>(null);
  const [lastUsedAccount, setLastUsedAccount] = useState("");

  useEffect(() => {
    if (!addGroupMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        addGroupMenuRef.current &&
        !addGroupMenuRef.current.contains(e.target as Node)
      ) {
        setAddGroupMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAddGroupMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [addGroupMenuOpen]);

  // 1. Cột Bài viết gốc (tự đồng bộ 1-1 từ các bài Group & Seeding + bài đăng nhanh cũ nếu có)
  const postColumns = useMemo<MatrixPostColumn[]>(() => {
    const cols: MatrixPostColumn[] = [];
    const childTasksByParent = new Map<string, TaskItem[]>();
    for (const t of allProjectTasks) {
      if (t.parentTaskId) {
        const list = childTasksByParent.get(t.parentTaskId) ?? [];
        list.push(t);
        childTasksByParent.set(t.parentTaskId, list);
      }
    }

    const sortedPosts = [...posts].sort(
      (a, b) =>
        new Date(b.scheduledPublishAt || b.createdAt).getTime() -
        new Date(a.scheduledPublishAt || a.createdAt).getTime()
    );

    for (const p of sortedPosts) {
      const seen = new Set<string>();
      const deliverables: GroupDispatchDeliverable[] = [];
      for (const a of p.assets ?? []) {
        if (!a.url || seen.has(a.url)) continue;
        seen.add(a.url);
        deliverables.push({
          id: a.id,
          kind: a.kind,
          label: a.label,
          url: a.url,
          source: "POST_ASSET",
        });
      }
      for (const child of childTasksByParent.get(p.id) ?? []) {
        for (const a of child.assets ?? []) {
          if (!a.url || seen.has(a.url)) continue;
          seen.add(a.url);
          deliverables.push({
            id: a.id,
            kind: a.kind,
            label: a.label || child.title,
            url: a.url,
            source: "MEDIA_ORDER",
          });
        }
      }
      cols.push({
        key: `task:${p.id}`,
        taskId: p.id,
        customTitle: null,
        code: p.code,
        title: p.title,
        caption: p.caption ?? null,
        postFormat: p.postFormat ?? null,
        status: p.status,
        scheduledPublishAt: p.scheduledPublishAt
          ? typeof p.scheduledPublishAt === "string"
            ? p.scheduledPublishAt
            : p.scheduledPublishAt.toISOString()
          : null,
        createdAt:
          typeof p.createdAt === "string"
            ? p.createdAt
            : p.createdAt.toISOString(),
        deliverables,
        sourceLabel: p.sourceTask
          ? p.sourceTask.project?.name || p.sourceTask.code
          : null,
      });
    }

    // Giữ lại các bài đăng nhanh cũ (nếu có)
    const customMap = new Map<string, MatrixPostColumn>();
    for (const d of dispatches) {
      if (d.taskId) continue;
      const title = (d.customTitle || "Bài đăng nhanh").trim();
      const key = `custom:${title.toLowerCase()}`;
      if (!customMap.has(key)) {
        customMap.set(key, {
          key,
          taskId: null,
          customTitle: title,
          code: null,
          title,
          caption: d.customContent ?? null,
          postFormat: null,
          status: null,
          scheduledPublishAt: d.scheduledAt,
          createdAt: d.createdAt,
          deliverables: [],
        });
      }
    }

    return [...cols, ...Array.from(customMap.values())];
  }, [posts, allProjectTasks, dispatches]);

  const effectiveBulkColKey =
    bulkColKey && postColumns.some((c) => c.key === bulkColKey)
      ? bulkColKey
      : postColumns[0]?.key ?? "";

  // Tra cứu O(1) theo ô
  const dispatchByCellKey = useMemo(() => {
    const map = new Map<string, GroupDispatchItem>();
    for (const d of dispatches) {
      const colKey = d.taskId
        ? `task:${d.taskId}`
        : `custom:${(d.customTitle || "Bài đăng nhanh").trim().toLowerCase()}`;
      const key = `${d.groupId}__${colKey}`;
      if (!map.has(key)) map.set(key, d);
    }
    return map;
  }, [dispatches]);

  const commentsByCellKey = useMemo(() => {
    const map = new Map<string, GroupCommentLogItem[]>();
    for (const c of commentLogs) {
      if (!c.taskId) continue;
      const key = `${c.groupId}__task:${c.taskId}`;
      const arr = map.get(key) ?? [];
      arr.push(c);
      map.set(key, arr);
    }
    return map;
  }, [commentLogs]);

  const commentsByGroupId = useMemo(() => {
    const map = new Map<string, GroupCommentLogItem[]>();
    for (const c of commentLogs) {
      const arr = map.get(c.groupId) ?? [];
      arr.push(c);
      map.set(c.groupId, arr);
    }
    return map;
  }, [commentLogs]);

  const todayYmd = getVnDateString();

  // Mục 6: Thanh đếm KPI Seeding trong ngày (tính live từ dispatches & commentLogs)
  const seedingKpi = useMemo(() => {
    let todayPublished = 0;
    let todayWaiting = 0;
    let totalPublished = 0;
    let totalWaiting = 0;

    for (const d of dispatches) {
      if (d.status === "PUBLISHED") {
        totalPublished += 1;
        const refDate = d.publishedAt || d.updatedAt;
        if (refDate && getVnDateString(new Date(refDate)) === todayYmd) {
          todayPublished += 1;
        }
      } else if (d.status === "WAITING_APPROVAL") {
        totalWaiting += 1;
        if (d.updatedAt && getVnDateString(new Date(d.updatedAt)) === todayYmd) {
          todayWaiting += 1;
        }
      }
    }

    let todayComments = 0;
    let totalComments = 0;
    for (const c of commentLogs) {
      totalComments += c.commentCount;
      if (c.loggedDate === todayYmd) {
        todayComments += c.commentCount;
      }
    }

    return {
      todayPublished,
      todayWaiting,
      todayComments,
      totalPublished,
      totalWaiting,
      totalComments,
    };
  }, [dispatches, commentLogs, todayYmd]);

  const effectiveUnpostedColKey =
    unpostedColKey === "ANY" ||
    postColumns.some((c) => c.key === unpostedColKey)
      ? unpostedColKey
      : postColumns[0]?.key ?? "ANY";

  const waitingGroupCount = useMemo(() => {
    let count = 0;
    for (const g of groups) {
      const hasWaiting = postColumns.some(
        (c) =>
          dispatchByCellKey.get(`${g.id}__${c.key}`)?.status ===
          "WAITING_APPROVAL"
      );
      if (hasWaiting) count += 1;
    }
    return count;
  }, [groups, postColumns, dispatchByCellKey]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (typeFilter !== "ALL" && g.groupType !== typeFilter) return false;
      if (healthFilter !== "ALL" && g.healthStatus !== healthFilter)
        return false;
      if (ruleFilter === "OPEN" && g.postingRule !== "OPEN") return false;
      if (
        ruleFilter === "APPROVAL_REQUIRED" &&
        g.postingRule !== "APPROVAL_REQUIRED"
      ) {
        return false;
      }
      if (
        ruleFilter === "OTHER" &&
        (g.postingRule === "OPEN" || g.postingRule === "APPROVAL_REQUIRED")
      ) {
        return false;
      }

      if (dispatchFilter === "WAITING") {
        const hasWaiting = postColumns.some(
          (c) =>
            dispatchByCellKey.get(`${g.id}__${c.key}`)?.status ===
            "WAITING_APPROVAL"
        );
        if (!hasWaiting) return false;
      } else if (dispatchFilter === "UNPOSTED" && postColumns.length > 0) {
        if (effectiveUnpostedColKey === "ANY") {
          const hasAnyUnposted = postColumns.some((c) => {
            const d = dispatchByCellKey.get(`${g.id}__${c.key}`);
            return !d || d.status === "PENDING";
          });
          if (!hasAnyUnposted) return false;
        } else {
          const d = dispatchByCellKey.get(
            `${g.id}__${effectiveUnpostedColKey}`
          );
          if (d && d.status !== "PENDING") return false;
        }
      }

      if (q) {
        const hay =
          `${g.name} ${g.category || ""} ${g.url || ""} ${g.ruleNote || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    groups,
    searchQuery,
    typeFilter,
    healthFilter,
    ruleFilter,
    dispatchFilter,
    effectiveUnpostedColKey,
    postColumns,
    dispatchByCellKey,
  ]);

  const ruleCounts = useMemo(() => {
    let open = 0;
    let approval = 0;
    let other = 0;
    for (const g of groups) {
      if (g.postingRule === "OPEN") open += 1;
      else if (g.postingRule === "APPROVAL_REQUIRED") approval += 1;
      else other += 1;
    }
    return { open, approval, other };
  }, [groups]);

  const groupedSections = useMemo(() => {
    const openList = filteredGroups.filter((g) => g.postingRule === "OPEN");
    const approvalList = filteredGroups.filter(
      (g) => g.postingRule === "APPROVAL_REQUIRED"
    );
    const otherList = filteredGroups.filter(
      (g) => g.postingRule !== "OPEN" && g.postingRule !== "APPROVAL_REQUIRED"
    );
    return { openList, approvalList, otherList };
  }, [filteredGroups]);

  const typeCounts = useMemo(() => {
    let fbAdmin = 0;
    let fbSeeding = 0;
    let zalo = 0;
    for (const g of groups) {
      if (g.groupType === "FB_ADMIN") fbAdmin += 1;
      else if (g.groupType === "FB_SEEDING") fbSeeding += 1;
      else if (g.groupType === "ZALO") zalo += 1;
    }
    return { fbAdmin, fbSeeding, zalo };
  }, [groups]);

  const selectedSet = useMemo(
    () => new Set(selectedGroupIds),
    [selectedGroupIds]
  );

  const recentAccounts = useMemo(() => {
    const seen = new Map<string, { label: string; ts: number }>();
    if (lastUsedAccount.trim()) {
      seen.set(lastUsedAccount.trim().toLowerCase(), {
        label: lastUsedAccount.trim(),
        ts: Number.MAX_SAFE_INTEGER,
      });
    }
    for (const d of dispatches) {
      const acc = d.accountUsed?.trim();
      if (!acc) continue;
      const key = acc.toLowerCase();
      const ts = new Date(d.updatedAt).getTime();
      const prev = seen.get(key);
      if (!prev || ts > prev.ts) {
        seen.set(key, { label: acc, ts });
      }
    }
    for (const c of commentLogs) {
      const acc = c.accountUsed?.trim();
      if (!acc) continue;
      const key = acc.toLowerCase();
      const ts = new Date(c.createdAt).getTime();
      const prev = seen.get(key);
      if (!prev || ts > prev.ts) {
        seen.set(key, { label: acc, ts });
      }
    }
    return Array.from(seen.values())
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 6)
      .map((item) => item.label);
  }, [dispatches, commentLogs, lastUsedAccount]);

  const waitingApprovalQueue = useMemo(() => {
    const items: Array<{ groupId: string; columnKey: string }> = [];
    for (const col of postColumns) {
      for (const g of filteredGroups) {
        const d = dispatchByCellKey.get(`${g.id}__${col.key}`);
        if (d?.status === "WAITING_APPROVAL") {
          items.push({ groupId: g.id, columnKey: col.key });
        }
      }
    }
    return items;
  }, [postColumns, filteredGroups, dispatchByCellKey]);

  const effectiveCell =
    runnerState && !runnerState.isCompleted
      ? runnerState.queue[runnerState.currentIndex] ?? null
      : activeCell;

  const activeGroup = effectiveCell
    ? groups.find((g) => g.id === effectiveCell.groupId) ?? null
    : null;
  const activeColumn = effectiveCell
    ? postColumns.find((c) => c.key === effectiveCell.columnKey) ?? null
    : null;
  const activeDispatch =
    activeGroup && activeColumn
      ? dispatchByCellKey.get(`${activeGroup.id}__${activeColumn.key}`) ?? null
      : null;
  const activeCellComments =
    activeGroup && activeColumn?.taskId
      ? commentsByCellKey.get(`${activeGroup.id}__task:${activeColumn.taskId}`) ??
        []
      : [];

  const remainingInActiveColumnCount = useMemo(() => {
    if (!activeColumn) return 0;
    let count = 0;
    for (const g of filteredGroups) {
      if (g.healthStatus === "RESTRICTED" || g.healthStatus === "PAUSED") {
        continue;
      }
      const d = dispatchByCellKey.get(`${g.id}__${activeColumn.key}`);
      if (!d || d.status === "PENDING") count += 1;
    }
    return count;
  }, [activeColumn, filteredGroups, dispatchByCellKey]);

  function startPostSeedingRunner(
    col: MatrixPostColumn,
    options?: {
      onlyGroupIds?: string[];
      startGroupId?: string;
      allowRestricted?: boolean;
      sectionLabel?: string;
    }
  ) {
    const explicitSet =
      options?.onlyGroupIds && options.onlyGroupIds.length > 0
        ? new Set(options.onlyGroupIds)
        : null;

    const targetGroups = filteredGroups.filter((g) => {
      if (explicitSet && !explicitSet.has(g.id)) return false;
      if (
        !options?.allowRestricted &&
        (g.healthStatus === "RESTRICTED" || g.healthStatus === "PAUSED")
      ) {
        return false;
      }
      const d = dispatchByCellKey.get(`${g.id}__${col.key}`);
      return !d || d.status === "PENDING";
    });

    if (targetGroups.length === 0) {
      // Nếu không còn group chưa đăng, kiểm tra có group đang Chờ duyệt của bài này không
      const waitingItems = filteredGroups
        .filter((g) => {
          if (explicitSet && !explicitSet.has(g.id)) return false;
          return (
            dispatchByCellKey.get(`${g.id}__${col.key}`)?.status ===
            "WAITING_APPROVAL"
          );
        })
        .map((g) => ({ groupId: g.id, columnKey: col.key }));

      if (waitingItems.length > 0) {
        setActiveCell(null);
        setRunnerState({
          mode: "REVIEW_WAITING",
          title: options?.sectionLabel
            ? `${col.title} (${options.sectionLabel})`
            : col.title,
          queue: waitingItems,
          currentIndex: 0,
          savedByIndex: {},
          skippedIndices: [],
          isCompleted: false,
          stickyAccount: lastUsedAccount || recentAccounts[0] || "",
          stickyPicId: currentUserId,
        });
        showToast(
          `Đã xong phần rải bài — mở soát ${waitingItems.length} group đang Chờ duyệt!`
        );
        return;
      }

      showToast(
        "Tất cả group khả dụng trong bộ lọc hiện tại đã đăng bài này rồi!",
        "info"
      );
      return;
    }

    // Tự ưu tiên chạy Group Đăng luôn (OPEN) trước -> rồi mới tới Group Chờ duyệt (APPROVAL_REQUIRED)
    const rulePriority = (r: CommunityGroupRuleValue) =>
      r === "OPEN" ? 0 : r === "APPROVAL_REQUIRED" ? 1 : 2;
    let ordered = [...targetGroups].sort(
      (a, b) => rulePriority(a.postingRule) - rulePriority(b.postingRule)
    );
    if (options?.startGroupId) {
      const idx = ordered.findIndex((g) => g.id === options.startGroupId);
      if (idx > 0) {
        ordered = [...ordered.slice(idx), ...ordered.slice(0, idx)];
      }
    }

    const queue = ordered.map((g) => ({
      groupId: g.id,
      columnKey: col.key,
    }));

    setActiveCell(null);
    setRunnerState({
      mode: "SEED_POST",
      title: options?.sectionLabel
        ? `${col.title} (${options.sectionLabel})`
        : col.title,
      queue,
      currentIndex: 0,
      savedByIndex: {},
      skippedIndices: [],
      isCompleted: false,
      stickyAccount: lastUsedAccount || recentAccounts[0] || "",
      stickyPicId: currentUserId,
    });
  }

  function startWaitingReviewRunner(col?: MatrixPostColumn) {
    const queue = col
      ? filteredGroups
          .filter(
            (g) =>
              dispatchByCellKey.get(`${g.id}__${col.key}`)?.status ===
              "WAITING_APPROVAL"
          )
          .map((g) => ({ groupId: g.id, columnKey: col.key }))
      : waitingApprovalQueue;

    if (queue.length === 0) {
      showToast("Hiện không có bài nào đang ở trạng thái Chờ duyệt.", "info");
      return;
    }

    setActiveCell(null);
    setRunnerState({
      mode: "REVIEW_WAITING",
      title: col ? col.title : `Tất cả bài đang Chờ duyệt (${queue.length} ô)`,
      queue,
      currentIndex: 0,
      savedByIndex: {},
      skippedIndices: [],
      isCompleted: false,
      stickyAccount: lastUsedAccount || recentAccounts[0] || "",
      stickyPicId: currentUserId,
    });
  }

  const runnerControls: SeedingRunnerControls | null = useMemo(() => {
    if (!runnerState) return null;
    const savedStatuses = Object.values(runnerState.savedByIndex);
    const publishedCount = savedStatuses.filter((s) => s === "PUBLISHED").length;
    const waitingCount = savedStatuses.filter(
      (s) => s === "WAITING_APPROVAL"
    ).length;
    const rejectedCount = savedStatuses.filter((s) => s === "REJECTED").length;
    const skippedUnique = runnerState.skippedIndices.filter(
      (idx) => runnerState.savedByIndex[idx] === undefined
    );

    return {
      mode: runnerState.mode,
      title: runnerState.title,
      currentIndex: runnerState.currentIndex,
      total: runnerState.queue.length,
      savedCount: savedStatuses.length,
      publishedCount,
      waitingCount,
      rejectedCount,
      skippedCount: skippedUnique.length,
      isCompleted: runnerState.isCompleted,
      stickyAccount: runnerState.stickyAccount,
      stickyPicId: runnerState.stickyPicId,
      onPrev: () => {
        setRunnerState((prev) => {
          if (!prev || prev.currentIndex <= 0) return prev;
          return {
            ...prev,
            isCompleted: false,
            currentIndex: prev.currentIndex - 1,
          };
        });
      },
      onSkip: () => {
        setRunnerState((prev) => {
          if (!prev) return null;
          const nextSkipped = prev.skippedIndices.includes(prev.currentIndex)
            ? prev.skippedIndices
            : [...prev.skippedIndices, prev.currentIndex];
          const nextIdx = prev.currentIndex + 1;
          if (nextIdx >= prev.queue.length) {
            return {
              ...prev,
              skippedIndices: nextSkipped,
              isCompleted: true,
            };
          }
          return {
            ...prev,
            skippedIndices: nextSkipped,
            currentIndex: nextIdx,
          };
        });
      },
      onSavedAdvance: ({ status: savedSt, accountUsed: acc, picId: savedPic }) => {
        if (acc) setLastUsedAccount(acc);
        setRunnerState((prev) => {
          if (!prev) return null;
          const nextSavedByIndex = {
            ...prev.savedByIndex,
            [prev.currentIndex]: savedSt,
          };
          const nextSkipped = prev.skippedIndices.filter(
            (idx) => idx !== prev.currentIndex
          );
          const nextIdx = prev.currentIndex + 1;
          return {
            ...prev,
            savedByIndex: nextSavedByIndex,
            skippedIndices: nextSkipped,
            stickyAccount: acc || prev.stickyAccount,
            stickyPicId: savedPic || prev.stickyPicId,
            currentIndex: nextIdx < prev.queue.length ? nextIdx : prev.currentIndex,
            isCompleted: nextIdx >= prev.queue.length,
          };
        });
      },
      onRestartSkipped:
        skippedUnique.length > 0
          ? () => {
              setRunnerState((prev) => {
                if (!prev) return null;
                const retryQueue = skippedUnique
                  .map((i) => prev.queue[i])
                  .filter(Boolean);
                if (retryQueue.length === 0) return null;
                return {
                  ...prev,
                  queue: retryQueue,
                  currentIndex: 0,
                  savedByIndex: {},
                  skippedIndices: [],
                  isCompleted: false,
                };
              });
            }
          : undefined,
      onFinish: () => {
        setRunnerState(null);
        setActiveCell(null);
      },
    };
  }, [runnerState]);

  // ---- Handlers (1-2 chạm) ----
  async function upsertCell(
    groupId: string,
    col: MatrixPostColumn,
    payload: Record<string, unknown>,
    toastMsg: string
  ) {
    const key = `${groupId}__${col.key}`;
    setBusyKey(key);
    try {
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "UPSERT_CELL",
          groupId,
          taskId: col.taskId,
          customTitle: col.taskId ? null : col.customTitle || col.title,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật được ô này.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast(toastMsg);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveInlineLink() {
    if (!inlineLinkCell) return;
    const { groupId, col, value } = inlineLinkCell;
    const clean = value.trim();
    setInlineLinkCell(null);
    await upsertCell(
      groupId,
      col,
      { publishedUrl: clean || null },
      clean ? "Đã lưu link & chuyển sang Đã lên bài!" : "Đã xóa link bài."
    );
  }

  async function handleQuickGroupRule(
    group: CommunityGroupItem,
    nextRule: CommunityGroupRuleValue
  ) {
    setBusyKey(`rule:${group.id}`);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: group.id, postingRule: nextRule }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đổi được quy chế đăng.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast(
        `${group.name} → ${GROUP_RULE_META[nextRule].shortLabel}`
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBulkRule(nextRule: CommunityGroupRuleValue) {
    if (selectedGroupIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupIds: selectedGroupIds,
          postingRule: nextRule,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đổi quy chế hàng loạt được.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setSelectedGroupIds([]);
      showToast(
        `Đã chuyển ${data.updatedCount} group → ${GROUP_RULE_META[nextRule].shortLabel}`
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleQuickGroupHealth(
    group: CommunityGroupItem,
    nextHealth: CommunityGroupHealthValue
  ) {
    setBusyKey(`health:${group.id}`);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: group.id, healthStatus: nextHealth }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đổi được tình trạng group.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast(`${group.name} → ${GROUP_HEALTH_META[nextHealth].shortLabel}`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleQuickAddGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!quickGroupName.trim()) return;
    setAddingQuickGroup(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: quickGroupName.trim(),
          groupType: quickGroupType,
          postingRule: quickGroupRule,
          healthStatus: "HEALTHY",
          picId: currentUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thêm được group.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setQuickGroupName("");
      showToast(`Đã thêm "${quickGroupName.trim()}"!`);
    } finally {
      setAddingQuickGroup(false);
    }
  }

  async function handleQuickAddPostColumn(e: React.FormEvent) {
    e.preventDefault();
    const title = quickColTitle.trim();
    if (!title) return;
    setAddingQuickCol(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          title,
          platform: "Group",
          taskType: "CONTENT_SOCIAL",
          postFormat: "Ảnh",
          assigneeId: currentUserId,
          assigneeIds: [currentUserId],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không tạo được bài viết mới.", "error");
        return;
      }
      onTaskCreated(data.task);
      setQuickColTitle("");
      setQuickColOpen(false);
      showToast(`Đã thêm cột "${title}"!`);
    } finally {
      setAddingQuickCol(false);
    }
  }

  async function handleBulkColumnStatus(nextStatus: GroupDispatchStatusValue) {
    const col = postColumns.find((c) => c.key === effectiveBulkColKey);
    if (!col || selectedGroupIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "BULK_UPSERT_COLUMN",
          groupIds: selectedGroupIds,
          taskId: col.taskId,
          customTitle: col.taskId ? null : col.customTitle || col.title,
          status: nextStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật hàng loạt được.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setSelectedGroupIds([]);
      showToast(
        `Đã chuyển ${data.affectedCount} group sang ${DISPATCH_STATUS_META[nextStatus].shortLabel}!`
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkHealth(nextHealth: CommunityGroupHealthValue) {
    if (selectedGroupIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupIds: selectedGroupIds,
          healthStatus: nextHealth,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đổi tình trạng hàng loạt được.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setSelectedGroupIds([]);
      showToast(
        `Đã đổi tình trạng ${data.updatedCount} group → ${GROUP_HEALTH_META[nextHealth].shortLabel}`
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleConfirmRemoveGroups() {
    if (!removeGroupIds || removeGroupIds.length === 0) return;
    setRemovingGroups(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupIds: removeGroupIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không gỡ được group.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setSelectedGroupIds((prev) =>
        prev.filter((id) => !removeGroupIds.includes(id))
      );
      setRemoveGroupIds(null);
      showToast(`Đã gỡ ${data.removedCount} group khỏi dự án.`);
    } finally {
      setRemovingGroups(false);
    }
  }

  async function handleSeedSampleGroups() {
    setSeedingSamples(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "BULK_CREATE",
          defaultPicId: currentUserId,
          groups: SAMPLE_COMMUNITY_GROUPS,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không tạo được nhóm mẫu.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast("Đã tạo nhanh 3 group mẫu (FB Admin / FB Seeding / Zalo)!");
    } finally {
      setSeedingSamples(false);
    }
  }

  async function handleQuickRowComment(e: React.FormEvent) {
    e.preventDefault();
    if (!cmtPopover) return;
    setSavingQuickCmt(true);
    try {
      const count = Math.max(1, Number(quickCmtCount) || 1);
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "COMMENT_LOG",
          groupIds: [cmtPopover.group.id],
          taskId: null,
          commentCount: count,
          note: quickCmtNote.trim() || null,
          loggedDate: getVnDateString(),
          picId: currentUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được cmt seeding.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setQuickCmtNote("");
      setQuickCmtCount("5");
      showToast(`Đã ghi +${count} cmt cho "${cmtPopover.group.name}"!`);
    } finally {
      setSavingQuickCmt(false);
    }
  }

  async function handleDeleteSingleComment(logId: string) {
    const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commentLogIds: [logId] }),
    });
    const data = await res.json();
    if (res.ok) {
      onBundleChange(data.bundle);
      showToast("Đã xóa lượt cmt.");
    }
  }

  async function handleCopyCellAndOpen(
    group: CommunityGroupItem,
    col: MatrixPostColumn,
    d: GroupDispatchItem | null
  ) {
    const txt = (d?.customContent || col.caption || col.title).trim();
    try {
      await navigator.clipboard.writeText(txt);
      showToast(
        group.url
          ? `Đã copy bài & mở "${group.name}"!`
          : `Đã copy nội dung bài!`
      );
    } catch {
      showToast("Đã mở Group.", "info");
    }
    if (group.url) {
      window.open(group.url, "_blank", "noopener,noreferrer");
    }
  }

  function openRowCommentPopover(
    e: React.MouseEvent<HTMLButtonElement>,
    group: CommunityGroupItem
  ) {
    const rect = e.currentTarget.getBoundingClientRect();
    const width = 310;
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - width - 12)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < 270 ? Math.max(12, rect.top - 260) : rect.bottom + 6;
    setQuickCmtCount("5");
    setQuickCmtNote("");
    setCmtPopover({ group, top, left });
  }

  function toggleGroupCheck(id: string) {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSectionGroups(sectionGroups: CommunityGroupItem[]) {
    const allSelected =
      sectionGroups.length > 0 &&
      sectionGroups.every((g) => selectedSet.has(g.id));
    if (allSelected) {
      const vis = new Set(sectionGroups.map((g) => g.id));
      setSelectedGroupIds((prev) => prev.filter((id) => !vis.has(id)));
    } else {
      setSelectedGroupIds((prev) =>
        Array.from(new Set([...prev, ...sectionGroups.map((g) => g.id)]))
      );
    }
  }

  function renderMatrixSectionCard(opts: {
    sectionKey: "OPEN" | "APPROVAL_REQUIRED" | "OTHER";
    title: string;
    subtitle: string;
    sectionGroups: CommunityGroupItem[];
    frameClass: string;
    emptyFrameClass: string;
    headerBgClass: string;
    titleClass: string;
    badgeClass: string;
    theadBgClass: string;
    leftBorderAccentClass: string;
    runBtnClass: string;
    icon: React.ReactNode;
    emptyHint: string;
    showAddColInHeader: boolean;
  }) {
    const {
      sectionKey,
      title,
      subtitle,
      sectionGroups,
      frameClass,
      emptyFrameClass,
      headerBgClass,
      titleClass,
      badgeClass,
      theadBgClass,
      leftBorderAccentClass,
      runBtnClass,
      icon,
      emptyHint,
      showAddColInHeader,
    } = opts;

    const isCollapsed = Boolean(collapsedSections[sectionKey]);
    const sectionAllSelected =
      sectionGroups.length > 0 &&
      sectionGroups.every((g) => selectedSet.has(g.id));
    const sectionGroupIds = sectionGroups.map((g) => g.id);

    // Tìm bài mới nhất còn group chưa đăng trong khung này để hiện nút "▶ Chạy khung này"
    const primaryCol = postColumns[0] ?? null;
    const primaryColRemaining = primaryCol
      ? sectionGroups.filter((g) => {
          if (g.healthStatus === "RESTRICTED" || g.healthStatus === "PAUSED") {
            return false;
          }
          const d = dispatchByCellKey.get(`${g.id}__${primaryCol.key}`);
          return !d || d.status === "PENDING";
        }).length
      : 0;

    if (sectionGroups.length === 0) {
      return (
        <div
          key={sectionKey}
          data-testid={`matrix-section-${sectionKey}`}
          className={`rounded-[20px] border-2 border-dashed px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${emptyFrameClass}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 font-black ${titleClass}`}>
              {icon}
              {title}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-black ${badgeClass}`}>
              0
            </span>
            <span className="text-[11px] text-slate-500">{emptyHint}</span>
          </div>
        </div>
      );
    }

    return (
      <div
        key={sectionKey}
        data-testid={`matrix-section-${sectionKey}`}
        className={`rounded-[22px] border-2 bg-white shadow-sm overflow-hidden flex flex-col ${frameClass}`}
      >
        {/* Dải tiêu đề khung màu phân tách rõ ràng */}
        <div
          className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${headerBgClass}`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-black tracking-tight ${titleClass}`}
            >
              {icon}
              {title}
            </span>
            <span
              data-testid={`matrix-section-count-${sectionKey}`}
              className={`rounded-full px-2 py-0.5 text-[10.5px] font-black tabular-nums ${badgeClass}`}
            >
              {sectionGroups.length} group
            </span>
            <span className="hidden md:inline text-[11px] font-medium text-slate-500">
              • {subtitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {primaryCol && primaryColRemaining > 0 && (
              <button
                type="button"
                data-testid={`section-run-${sectionKey}`}
                onClick={() =>
                  startPostSeedingRunner(primaryCol, {
                    onlyGroupIds: sectionGroupIds,
                    sectionLabel: title,
                  })
                }
                title={`Chạy seeding liên tục cho bài "${primaryCol.title}" riêng trong khung ${title}`}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs transition ${runBtnClass}`}
              >
                <Play className="w-2.5 h-2.5 fill-current" />
                Chạy nhóm này ({primaryColRemaining})
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setCollapsedSections((prev) => ({
                  ...prev,
                  [sectionKey]: !prev[sectionKey],
                }))
              }
              className="rounded-xl bg-white/80 hover:bg-white border border-slate-200/80 px-2 py-1 text-[11px] font-bold text-slate-600 inline-flex items-center gap-1 cursor-pointer transition"
            >
              {isCollapsed ? (
                <>
                  Mở rộng
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Thu gọn
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {!isCollapsed && (
          <div className="overflow-auto max-h-[54vh]">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead className="sticky top-0 z-30">
                <tr className={`border-b border-slate-200 ${theadBgClass}`}>
                  <th
                    className={`sticky left-0 z-40 border-r-2 border-slate-200/90 px-3.5 py-2.5 text-left align-middle w-[290px] min-w-[290px] max-w-[290px] ${theadBgClass}`}
                  >
                    <label className="inline-flex items-center gap-2 font-extrabold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sectionAllSelected}
                        onChange={() => toggleSectionGroups(sectionGroups)}
                        aria-label={`Chọn tất cả ${title}`}
                        className="rounded border-slate-300 text-teal-600 cursor-pointer"
                      />
                      <span>GROUP ({sectionGroups.length})</span>
                    </label>
                  </th>

                  {postColumns.map((col, idx) => {
                    let pubCount = 0;
                    let remainingSeedCount = 0;
                    let waitingColCount = 0;
                    for (const g of sectionGroups) {
                      const d = dispatchByCellKey.get(`${g.id}__${col.key}`);
                      if (d?.status === "PUBLISHED") {
                        pubCount += 1;
                      } else if (d?.status === "WAITING_APPROVAL") {
                        waitingColCount += 1;
                      } else if (
                        (!d || d.status === "PENDING") &&
                        g.healthStatus !== "RESTRICTED" &&
                        g.healthStatus !== "PAUSED"
                      ) {
                        remainingSeedCount += 1;
                      }
                    }

                    return (
                      <th
                        key={col.key}
                        data-testid={`matrix-col-header-${sectionKey}-${col.key}`}
                        className={`border-r border-slate-200/80 px-3 py-2 text-left align-top min-w-[235px] max-w-[260px] ${
                          idx % 2 === 0 ? "bg-white/70" : "bg-white"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (col.taskId) onOpenPostEditor(col.taskId);
                              }}
                              title={
                                col.taskId
                                  ? `Bấm để sửa bài gốc & ấn phẩm: ${col.title}`
                                  : col.title
                              }
                              className={`text-left font-extrabold text-slate-900 leading-snug line-clamp-1 ${
                                col.taskId
                                  ? "hover:text-teal-700 cursor-pointer"
                                  : ""
                              }`}
                            >
                              {col.title}
                            </button>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-black shrink-0 ${
                                sectionGroups.length > 0 &&
                                pubCount === sectionGroups.length
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {pubCount}/{sectionGroups.length}
                            </span>
                          </div>

                          {col.sourceLabel && (
                            <div
                              className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200/80 text-teal-800 px-2 py-0.5 text-[10px] font-bold max-w-full truncate"
                              title={`Chuyển tiếp từ: ${col.sourceLabel}`}
                            >
                              <span className="shrink-0">↪</span>
                              <span className="truncate">{col.sourceLabel}</span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                            <div className="flex items-center gap-1">
                              {remainingSeedCount > 0 ? (
                                <button
                                  type="button"
                                  data-testid={`matrix-col-run-seeding-${sectionKey}-${col.key}`}
                                  onClick={() =>
                                    startPostSeedingRunner(col, {
                                      onlyGroupIds: sectionGroupIds,
                                      sectionLabel: title,
                                    })
                                  }
                                  title={`Chạy seeding liên tục qua ${remainingSeedCount} group chưa đăng trong khung ${title}`}
                                  className={`rounded-lg px-2 py-0.5 font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs transition ${runBtnClass}`}
                                >
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  Chạy ({remainingSeedCount})
                                </button>
                              ) : waitingColCount > 0 ? (
                                <button
                                  type="button"
                                  data-testid={`matrix-col-review-waiting-${sectionKey}-${col.key}`}
                                  onClick={() => startWaitingReviewRunner(col)}
                                  title={`Soát ${waitingColCount} group đang Chờ duyệt của bài này`}
                                  className="rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-2 py-0.5 font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs transition"
                                >
                                  <Clock className="w-2.5 h-2.5" />
                                  Soát ({waitingColCount})
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => {
                                  const txt = (
                                    col.caption || col.title
                                  ).trim();
                                  void navigator.clipboard.writeText(txt);
                                  showToast(`Đã copy "${col.title}"!`);
                                }}
                                className="rounded-lg bg-white hover:bg-teal-50 border border-slate-200 text-slate-600 hover:text-teal-800 px-2 py-0.5 font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-2.5 h-2.5" />
                                Copy
                              </button>
                              {col.deliverables.length > 0 && (
                                <a
                                  href={col.deliverables[0].url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-1.5 py-0.5 font-bold inline-flex items-center gap-0.5"
                                  title="Mở ấn phẩm đính kèm"
                                >
                                  <ImageIcon className="w-2.5 h-2.5" />
                                  {col.deliverables.length}
                                </a>
                              )}
                            </div>

                            {col.taskId && (
                              <button
                                type="button"
                                onClick={() => onOpenPostEditor(col.taskId!)}
                                className="text-[10.5px] font-bold text-slate-400 hover:text-teal-700 cursor-pointer"
                              >
                                Sửa
                              </button>
                            )}
                          </div>
                        </div>
                      </th>
                    );
                  })}

                  {showAddColInHeader ? (
                    <th className="bg-[#F9FBFF] px-3 py-2 text-left align-middle min-w-[165px]">
                      {quickColOpen ? (
                        <form
                          onSubmit={handleQuickAddPostColumn}
                          className="space-y-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            data-testid="matrix-quick-col-input"
                            value={quickColTitle}
                            onChange={(e) => setQuickColTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") setQuickColOpen(false);
                            }}
                            placeholder="Tiêu đề bài mới..."
                            className="w-full rounded-xl border border-teal-400 bg-white px-2.5 py-1 text-xs font-semibold focus:outline-none"
                          />
                          <div className="flex items-center gap-1">
                            <button
                              type="submit"
                              data-testid="matrix-quick-col-submit"
                              disabled={addingQuickCol || !quickColTitle.trim()}
                              className="rounded-lg bg-teal-600 text-white px-2.5 py-1 text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                            >
                              {addingQuickCol ? "..." : "Thêm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setQuickColOpen(false)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500 cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          data-testid="matrix-quick-col-open-btn"
                          onClick={() => setQuickColOpen(true)}
                          className="w-full rounded-xl border border-dashed border-slate-300 hover:border-teal-400 bg-white hover:bg-teal-50/60 text-slate-500 hover:text-teal-800 px-3 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Thêm cột bài
                        </button>
                      )}
                    </th>
                  ) : (
                    <th className="bg-white/50 min-w-[40px]" />
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 bg-white">
                {sectionGroups.map((g) => {
                  const typeMeta = GROUP_TYPE_META[g.groupType];
                  const healthMeta = GROUP_HEALTH_META[g.healthStatus];
                  const ruleMeta = GROUP_RULE_META[g.postingRule];
                  const recency = formatGroupPostRecency(
                    g.lastPostedAt,
                    todayYmd
                  );
                  const checked = selectedSet.has(g.id);
                  const healthBusy = busyKey === `health:${g.id}`;
                  const ruleBusy = busyKey === `rule:${g.id}`;

                  return (
                    <tr
                      key={g.id}
                      data-testid={`matrix-row-${g.id}`}
                      className={`transition ${
                        checked ? "bg-teal-50/35" : "hover:bg-blue-50/15"
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-20 border-l-4 ${leftBorderAccentClass} border-r-2 border-slate-200/90 px-3 py-2.5 align-middle shadow-[4px_0_10px_-6px_rgba(15,23,42,0.1)] ${
                          checked ? "bg-[#EFFCF9]" : "bg-white"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGroupCheck(g.id)}
                            aria-label={`Chọn ${g.name}`}
                            className="mt-1 rounded border-slate-300 text-teal-600 cursor-pointer shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1">
                              <PlatformLogo
                                platform={typeMeta.platformIcon}
                                size="xs"
                              />
                              <button
                                type="button"
                                data-testid={`group-edit-name-${g.id}`}
                                onClick={() =>
                                  setGroupEditorState({ open: true, group: g })
                                }
                                title="Bấm để sửa thông tin, luật hoặc gỡ group"
                                className="font-extrabold text-slate-900 hover:text-teal-700 text-left truncate cursor-pointer"
                              >
                                {g.name}
                              </button>
                              {g.url && (
                                <a
                                  href={g.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Mở Group"
                                  className="text-blue-500 hover:text-blue-700 p-0.5 shrink-0"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-extrabold ${typeMeta.badgeClass}`}
                              >
                                {typeMeta.shortLabel}
                              </span>

                              {/* Đổi quy chế Đăng luôn / Chờ duyệt 1 chạm */}
                              <div
                                className={
                                  ruleBusy ? "opacity-50 pointer-events-none" : ""
                                }
                              >
                                <FilterSelectDropdown
                                  value={g.postingRule}
                                  onChange={(v) =>
                                    void handleQuickGroupRule(
                                      g,
                                      v as CommunityGroupRuleValue
                                    )
                                  }
                                  ariaLabel={`Quy chế đăng ${g.name}`}
                                  compact
                                  wrapperClassName="w-auto inline-block"
                                  buttonClassName={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-extrabold ${ruleMeta.badgeClass}`}
                                  options={[
                                    { value: "OPEN", label: "⚡ Đăng luôn" },
                                    {
                                      value: "APPROVAL_REQUIRED",
                                      label: "⏳ Chờ duyệt",
                                    },
                                    {
                                      value: "COMMENT_ONLY",
                                      label: "💬 Chỉ cmt",
                                    },
                                    {
                                      value: "ADMIN_ONLY",
                                      label: "🔒 Chỉ Admin",
                                    },
                                  ]}
                                />
                              </div>

                              <div
                                className={
                                  healthBusy
                                    ? "opacity-50 pointer-events-none"
                                    : ""
                                }
                              >
                                <FilterSelectDropdown
                                  value={g.healthStatus}
                                  onChange={(v) =>
                                    void handleQuickGroupHealth(
                                      g,
                                      v as CommunityGroupHealthValue
                                    )
                                  }
                                  ariaLabel={`Tình trạng ${g.name}`}
                                  compact
                                  wrapperClassName="w-auto inline-block"
                                  leadingIcon={
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${healthMeta.dotClass}`}
                                    />
                                  }
                                  buttonClassName={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold ${healthMeta.badgeClass}`}
                                  options={[
                                    { value: "HEALTHY", label: "Tốt" },
                                    { value: "WATCH", label: "Duyệt khó" },
                                    { value: "RESTRICTED", label: "Bị chặn" },
                                    { value: "PAUSED", label: "Tạm dừng" },
                                  ]}
                                />
                              </div>

                              {g.memberCount > 0 && (
                                <span className="text-[10px] font-semibold text-slate-400">
                                  {formatMemberCount(g.memberCount)}
                                </span>
                              )}

                              <span
                                data-testid={`group-recency-${g.id}`}
                                title={recency.tooltip}
                                className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold inline-flex items-center gap-0.5 ${recency.badgeClass}`}
                              >
                                {recency.level === "TODAY" && (
                                  <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />
                                )}
                                {recency.label}
                              </span>

                              {g.groupType !== "ZALO" && (
                                <button
                                  type="button"
                                  data-testid={`group-row-cmt-btn-${g.id}`}
                                  onClick={(e) => openRowCommentPopover(e, g)}
                                  title="Ghi nhanh Comment Seeding theo ngày (2 chạm)"
                                  className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-extrabold inline-flex items-center gap-0.5 cursor-pointer transition ${
                                    g.stats.totalComments > 0
                                      ? "bg-violet-50 hover:bg-violet-100 border-violet-200 text-violet-700"
                                      : "bg-slate-50 hover:bg-violet-50 border-slate-200 text-slate-400 hover:text-violet-700"
                                  }`}
                                >
                                  <MessageCircle className="w-2.5 h-2.5" />
                                  {g.stats.totalComments}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {postColumns.map((col, colIdx) => {
                        const cellKey = `${g.id}__${col.key}`;
                        const d = dispatchByCellKey.get(cellKey) ?? null;
                        const cellCmts = col.taskId
                          ? commentsByCellKey.get(
                              `${g.id}__task:${col.taskId}`
                            ) ?? []
                          : [];
                        const cmtSum = cellCmts.reduce(
                          (acc, c) => acc + c.commentCount,
                          0
                        );
                        const isBusy = busyKey === cellKey;
                        const isInlineLinkOpen =
                          inlineLinkCell?.cellKey === cellKey;
                        const isSelectedCell =
                          effectiveCell?.groupId === g.id &&
                          effectiveCell?.columnKey === col.key;

                        const hasContent = Boolean(d || cmtSum > 0);
                        const stMeta = d ? DISPATCH_STATUS_META[d.status] : null;

                        return (
                          <td
                            key={col.key}
                            data-testid={`matrix-cell-${g.id}-${col.key}`}
                            className={`group/cell border-r border-slate-100 px-2.5 py-2 align-middle ${
                              isSelectedCell
                                ? "bg-teal-50/70 ring-2 ring-inset ring-teal-400"
                                : colIdx % 2 === 0
                                  ? "bg-[#FCFDFE]"
                                  : "bg-white"
                            } ${isBusy ? "opacity-50 pointer-events-none" : ""}`}
                          >
                            {!hasContent && !isInlineLinkOpen ? (
                              <div className="relative min-h-[46px] flex items-center justify-center">
                                <button
                                  type="button"
                                  data-testid={`cell-empty-open-${g.id}-${col.key}`}
                                  onClick={() =>
                                    setActiveCell({
                                      groupId: g.id,
                                      columnKey: col.key,
                                    })
                                  }
                                  title="Bấm để đăng bài, dán link, sửa mở bài hoặc ghi cmt"
                                  className="rounded-xl border border-dashed border-slate-300/90 hover:border-teal-400 bg-white hover:bg-teal-50 text-slate-400 hover:text-teal-700 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-0.5 opacity-45 group-hover/cell:opacity-100 cursor-pointer transition"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`cell-empty-quick-pub-${g.id}-${col.key}`}
                                  onClick={() =>
                                    void upsertCell(
                                      g.id,
                                      col,
                                      {
                                        status:
                                          g.postingRule === "APPROVAL_REQUIRED"
                                            ? "WAITING_APPROVAL"
                                            : "PUBLISHED",
                                      },
                                      g.postingRule === "APPROVAL_REQUIRED"
                                        ? `${g.name} → Chờ duyệt!`
                                        : `${g.name} → Đã lên bài!`
                                    )
                                  }
                                  title={
                                    g.postingRule === "APPROVAL_REQUIRED"
                                      ? "Đánh dấu Chờ duyệt ngay (1 chạm)"
                                      : "Đánh dấu Đã lên bài ngay (1 chạm)"
                                  }
                                  className={`absolute right-0.5 opacity-0 pointer-events-none group-hover/cell:opacity-100 group-hover/cell:pointer-events-auto inline-flex items-center gap-0.5 rounded-xl border px-2 py-1 text-[10px] font-extrabold cursor-pointer transition ${
                                    g.postingRule === "APPROVAL_REQUIRED"
                                      ? "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800"
                                      : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700"
                                  }`}
                                >
                                  {g.postingRule === "APPROVAL_REQUIRED" ? (
                                    <>
                                      <Clock className="w-3 h-3" />
                                      Chờ duyệt
                                    </>
                                  ) : (
                                    <>
                                      <Check className="w-3 h-3" />
                                      Đã lên
                                    </>
                                  )}
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1.5 min-h-[46px] flex flex-col justify-center">
                                <div className="flex items-center justify-between gap-1">
                                  <FilterSelectDropdown
                                    value={d?.status ?? "PENDING"}
                                    onChange={(v) =>
                                      void upsertCell(
                                        g.id,
                                        col,
                                        { status: v },
                                        `${g.name} → ${
                                          DISPATCH_STATUS_META[
                                            v as GroupDispatchStatusValue
                                          ].shortLabel
                                        }`
                                      )
                                    }
                                    ariaLabel={`Trạng thái ${g.name}`}
                                    compact
                                    wrapperClassName="w-auto inline-block"
                                    leadingIcon={
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          stMeta?.dotClass ?? "bg-slate-400"
                                        }`}
                                      />
                                    }
                                    buttonClassName={`rounded-xl border px-2 py-0.5 text-[10.5px] font-extrabold ${
                                      stMeta?.badgeClass ??
                                      DISPATCH_STATUS_META.PENDING.badgeClass
                                    }`}
                                    options={[
                                      { value: "PENDING", label: "Chưa đăng" },
                                      {
                                        value: "WAITING_APPROVAL",
                                        label: "Chờ duyệt",
                                      },
                                      { value: "PUBLISHED", label: "Đã lên" },
                                      { value: "REJECTED", label: "Bị xóa" },
                                    ]}
                                  />

                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyCellAndOpen(g, col, d)
                                      }
                                      title="Copy nội dung & mở Group"
                                      className="p-1 rounded-lg text-slate-400 hover:text-teal-700 hover:bg-teal-50 cursor-pointer"
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      data-testid={`cell-open-drawer-${g.id}-${col.key}`}
                                      onClick={() =>
                                        setActiveCell({
                                          groupId: g.id,
                                          columnKey: col.key,
                                        })
                                      }
                                      title="Chỉnh mở bài, xem ấn phẩm, nick & cmt"
                                      className="p-1 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                                    >
                                      <MoreHorizontal className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {isInlineLinkOpen ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      autoFocus
                                      data-testid={`cell-inline-link-input-${g.id}-${col.key}`}
                                      value={inlineLinkCell.value}
                                      onChange={(e) =>
                                        setInlineLinkCell((prev) =>
                                          prev
                                            ? { ...prev, value: e.target.value }
                                            : null
                                        )
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          void handleSaveInlineLink();
                                        } else if (e.key === "Escape") {
                                          setInlineLinkCell(null);
                                        }
                                      }}
                                      placeholder="Dán link + Enter..."
                                      className="w-full rounded-lg border border-teal-400 bg-white px-2 py-0.5 text-[10.5px] focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      data-testid={`cell-inline-link-save-${g.id}-${col.key}`}
                                      onClick={() => void handleSaveInlineLink()}
                                      className="p-1 rounded-lg bg-teal-600 text-white cursor-pointer shrink-0"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                                    {d?.publishedUrl ? (
                                      <a
                                        href={d.publishedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        data-testid={`cell-link-open-${g.id}-${col.key}`}
                                        className="inline-flex items-center gap-0.5 font-extrabold text-emerald-700 hover:underline"
                                      >
                                        <Link2 className="w-3 h-3 shrink-0" />
                                        Xem bài
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        data-testid={`cell-add-link-${g.id}-${col.key}`}
                                        onClick={() =>
                                          setInlineLinkCell({
                                            cellKey,
                                            groupId: g.id,
                                            col,
                                            value: d?.publishedUrl || "",
                                          })
                                        }
                                        className="inline-flex items-center gap-0.5 font-bold text-slate-400 hover:text-teal-700 cursor-pointer"
                                      >
                                        <Link2 className="w-3 h-3" />
                                        Dán link
                                      </button>
                                    )}

                                    {d?.taskId && d.customContent && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActiveCell({
                                            groupId: g.id,
                                            columnKey: col.key,
                                          })
                                        }
                                        title={d.customContent}
                                        className="rounded-md bg-violet-50 text-violet-700 border border-violet-200 px-1 py-0.5 text-[9.5px] font-extrabold cursor-pointer"
                                      >
                                        ✏️ Customize
                                      </button>
                                    )}

                                    {cmtSum > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActiveCell({
                                            groupId: g.id,
                                            columnKey: col.key,
                                          })
                                        }
                                        className="rounded-md bg-violet-100 text-violet-800 px-1.5 py-0.5 text-[9.5px] font-black cursor-pointer"
                                      >
                                        💬 +{cmtSum}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      <td className="bg-slate-50/20" />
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

  const content = (
    <div
      data-testid="group-matrix-panel"
      className={
        fullscreen
          ? "fixed inset-0 z-[110] bg-[#F7FAFE] p-3 sm:p-5 flex flex-col gap-3 overflow-hidden"
          : "space-y-3"
      }
    >
      {/* THANH CÔNG CỤ TINH GỌN 2 HÀNG PHẲNG: Hàng 1 (KPI Hôm nay + Nút hành động) | Hàng 2 (Tìm kiếm + Bộ lọc thẳng hàng) */}
      <div className="clay-card rounded-[20px] px-3 py-2.5 space-y-2 shrink-0">
        {/* Hàng 1: KPI Seeding Hôm nay gọn 1 dòng + Cụm nút hành động bên phải */}
        <div
          data-testid="seeding-daily-kpi-bar"
          className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0">
            <span className="inline-flex items-center gap-1 font-extrabold text-slate-700">
              <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              Hôm nay:
            </span>
            <span
              data-testid="seeding-kpi-today-published"
              className="font-extrabold text-emerald-700 tabular-nums"
            >
              {seedingKpi.todayPublished} lên
            </span>
            <span className="text-slate-300">·</span>
            {waitingApprovalQueue.length > 0 ? (
              <button
                type="button"
                data-testid="matrix-run-waiting-review-btn"
                onClick={() => startWaitingReviewRunner()}
                title="Bấm để mở chế độ Soát lần lượt các bài đang chờ Admin duyệt"
                className="inline-flex items-center gap-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 px-2 py-0.5 text-[11px] font-extrabold tabular-nums cursor-pointer transition"
              >
                <Clock className="w-3 h-3 text-amber-600" />
                <span data-testid="seeding-kpi-today-waiting">
                  {seedingKpi.totalWaiting} chờ duyệt · Soát →
                </span>
              </button>
            ) : (
              <span
                data-testid="seeding-kpi-today-waiting"
                className="font-semibold text-slate-400 tabular-nums"
              >
                0 chờ duyệt
              </span>
            )}
            <span className="text-slate-300">·</span>
            <span
              data-testid="seeding-kpi-today-comments"
              className="font-extrabold text-violet-700 tabular-nums"
            >
              {seedingKpi.todayComments} cmt
            </span>
            <span className="hidden xl:inline text-slate-200">|</span>
            <span className="hidden xl:inline text-[11px] font-medium text-slate-400 tabular-nums">
              Tổng dự án: {seedingKpi.totalPublished} lên · {seedingKpi.totalComments} cmt
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div ref={addGroupMenuRef} className="relative">
              <button
                type="button"
                data-testid="matrix-add-group-menu-btn"
                onClick={() => setAddGroupMenuOpen((v) => !v)}
                className="clay-pill rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-blue-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-teal-600" />
                Group
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {addGroupMenuOpen && (
                <div
                  data-testid="matrix-add-group-menu"
                  className="absolute right-0 mt-1.5 w-60 rounded-[20px] clay-popover p-1.5 z-50 space-y-0.5 text-xs"
                >
                  <button
                    type="button"
                    data-testid="menu-add-single-group-btn"
                    onClick={() => {
                      setAddGroupMenuOpen(false);
                      setGroupEditorState({ open: true, group: null });
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left font-bold text-slate-800 hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-600" />
                    Thêm 1 Group mới
                  </button>
                  <button
                    type="button"
                    data-testid="matrix-open-bulk-import-btn"
                    onClick={() => {
                      setAddGroupMenuOpen(false);
                      setBulkImportOpen(true);
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left font-bold text-slate-800 hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-blue-600" />
                    Dán hàng loạt từ Excel
                  </button>
                  {sharedGroups.length > 0 && (
                    <button
                      type="button"
                      data-testid="matrix-open-shared-btn"
                      onClick={() => {
                        setAddGroupMenuOpen(false);
                        setSharedPickerOpen(true);
                      }}
                      className="w-full rounded-xl px-3 py-2 text-left font-bold text-teal-800 hover:bg-teal-50 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <FolderPlus className="w-3.5 h-3.5 text-teal-600" />
                        Lấy từ Kho chung
                      </span>
                      <span className="rounded-full bg-teal-100 text-teal-800 px-1.5 py-0.5 text-[10px] font-black">
                        +{sharedGroups.length}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {onOpenPullFromProjects && (
              <button
                type="button"
                data-testid="matrix-pull-posts-btn"
                onClick={onOpenPullFromProjects}
                title="Lấy bài viết từ dự án khác (hoặc Fanpage cùng dự án) vào Group & Seeding"
                className="clay-pill rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-teal-800 hover:bg-teal-50 border border-teal-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-teal-600" />
                Lấy bài
              </button>
            )}

            <button
              type="button"
              data-testid="matrix-new-post-btn"
              onClick={onOpenCreatePost}
              className="clay-btn-ocean rounded-xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <PenLine className="w-3.5 h-3.5" />
              Bài mới
            </button>

            <button
              type="button"
              data-testid="matrix-fullscreen-btn"
              onClick={() => setFullscreen((v) => !v)}
              title={fullscreen ? "Thu gọn" : "Phóng to toàn màn hình"}
              className="clay-pill rounded-xl p-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-blue-50 inline-flex items-center gap-1 cursor-pointer"
            >
              {fullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-blue-600" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-blue-600" />
              )}
            </button>
          </div>
        </div>

        {/* Hàng 2: Tìm kiếm + Lọc loại Group + Lọc trạng thái đăng + Tình trạng (gọn 1 hàng duy nhất) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-44 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-testid="matrix-group-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm group..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white pl-8 pr-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none transition"
            />
          </div>

          <div className="inline-flex flex-wrap items-center rounded-xl bg-slate-100/85 p-0.5 gap-0.5">
            {(
              [
                { key: "ALL", label: `Tất cả (${groups.length})` },
                { key: "FB_ADMIN", label: `Admin (${typeCounts.fbAdmin})` },
                { key: "FB_SEEDING", label: `Seeding (${typeCounts.fbSeeding})` },
                { key: "ZALO", label: `Zalo (${typeCounts.zalo})` },
              ] as const
            ).map((pill) => {
              const active = typeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  data-testid={`matrix-type-filter-${pill.key}`}
                  onClick={() => setTypeFilter(pill.key)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition ${
                    active
                      ? pill.key === "ALL"
                        ? "bg-slate-900 text-white shadow-2xs"
                        : `${GROUP_TYPE_META[pill.key].pillActiveClass} shadow-2xs`
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center rounded-xl bg-slate-100/85 p-0.5 gap-0.5">
            {(
              [
                { id: "ALL", label: "Mọi ô" },
                { id: "UNPOSTED", label: "Chưa đăng" },
                {
                  id: "WAITING",
                  label:
                    waitingGroupCount > 0
                      ? `Chờ duyệt (${waitingGroupCount})`
                      : "Chờ duyệt",
                },
              ] as const
            ).map((opt) => {
              const active = dispatchFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`matrix-dispatch-filter-${opt.id}`}
                  onClick={() => {
                    setDispatchFilter(opt.id);
                    if (
                      opt.id === "UNPOSTED" &&
                      unpostedColKey === "ANY" &&
                      postColumns.length > 0
                    ) {
                      setUnpostedColKey(postColumns[0].key);
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition ${
                    active
                      ? opt.id === "WAITING"
                        ? "bg-amber-500 text-white shadow-2xs"
                        : opt.id === "UNPOSTED"
                          ? "bg-teal-600 text-white shadow-2xs"
                          : "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {dispatchFilter === "UNPOSTED" && postColumns.length > 0 && (
            <FilterSelectDropdown
              value={effectiveUnpostedColKey}
              onChange={setUnpostedColKey}
              ariaLabel="Lọc chưa đăng theo bài viết"
              compact
              wrapperClassName="w-full sm:w-44 shrink-0"
              buttonClassName="rounded-xl border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-[11px] font-extrabold text-teal-900"
              options={[
                { value: "ANY", label: "Còn sót bất kỳ bài nào" },
                ...postColumns.map((c) => ({
                  value: c.key,
                  label: c.title,
                })),
              ]}
            />
          )}

          <div className="flex items-center gap-1.5 sm:ml-auto shrink-0">
            <FilterSelectDropdown
              value={ruleFilter}
              onChange={(v) =>
                setRuleFilter(
                  v as "ALL" | "OPEN" | "APPROVAL_REQUIRED" | "OTHER"
                )
              }
              ariaLabel="Lọc quy chế đăng bài"
              compact
              wrapperClassName="w-auto shrink-0"
              buttonClassName={`rounded-xl border px-2.5 py-1 text-[11px] font-extrabold ${
                ruleFilter === "OPEN"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : ruleFilter === "APPROVAL_REQUIRED"
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-700"
              }`}
              options={[
                { value: "ALL", label: "Mọi quy chế" },
                { value: "OPEN", label: `⚡ Đăng luôn (${ruleCounts.open})` },
                {
                  value: "APPROVAL_REQUIRED",
                  label: `⏳ Chờ duyệt (${ruleCounts.approval})`,
                },
                ...(ruleCounts.other > 0
                  ? [
                      {
                        value: "OTHER",
                        label: `💬 Chỉ cmt / Admin (${ruleCounts.other})`,
                      },
                    ]
                  : []),
              ]}
            />

            <FilterSelectDropdown
              value={healthFilter}
              onChange={(v) =>
                setHealthFilter(v as "ALL" | CommunityGroupHealthValue)
              }
              ariaLabel="Lọc tình trạng group"
              compact
              wrapperClassName="w-auto shrink-0"
              buttonClassName="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700"
              options={[
                { value: "ALL", label: "Mọi tình trạng" },
                { value: "HEALTHY", label: "Hoạt động tốt" },
                { value: "WATCH", label: "Duyệt khó" },
                { value: "RESTRICTED", label: "Bị chặn / Khóa" },
                { value: "PAUSED", label: "Tạm dừng" },
              ]}
            />
          </div>
        </div>

        {/* Thanh hành động hàng loạt — CHỈ HIỆN khi tick chọn >= 1 dòng Group */}
        {selectedGroupIds.length > 0 && (
          <div
            data-testid="matrix-bulk-bar"
            className="rounded-2xl bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm"
          >
            <div className="flex items-center gap-2 font-extrabold">
              <span className="rounded-full bg-white/20 px-2 py-0.5">
                Đã chọn {selectedGroupIds.length} group
              </span>
              <button
                type="button"
                onClick={() => setSelectedGroupIds([])}
                className="text-sky-100 hover:text-white underline font-semibold cursor-pointer"
              >
                Bỏ chọn
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {postColumns.length > 0 && (
                <>
                  <FilterSelectDropdown
                    value={effectiveBulkColKey}
                    onChange={setBulkColKey}
                    ariaLabel="Chọn cột bài viết"
                    compact
                    wrapperClassName="w-auto max-w-[200px] inline-block"
                    buttonClassName="rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white px-2.5 py-1 text-xs font-bold max-w-[200px]"
                    chevronClassName="text-white/80"
                    options={postColumns.map((c) => ({
                      value: c.key,
                      label: c.title,
                    }))}
                  />
                  <button
                    type="button"
                    data-testid="matrix-bulk-run-seeding-btn"
                    disabled={bulkBusy}
                    onClick={() => {
                      const col = postColumns.find(
                        (c) => c.key === effectiveBulkColKey
                      );
                      if (col) {
                        startPostSeedingRunner(col, {
                          onlyGroupIds: selectedGroupIds,
                          allowRestricted: true,
                        });
                      }
                    }}
                    className="rounded-xl bg-white hover:bg-teal-50 text-teal-800 px-3 py-1 font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-xs"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Chạy seeding ({selectedGroupIds.length})
                  </button>
                  <button
                    type="button"
                    data-testid="matrix-bulk-mark-published-btn"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkColumnStatus("PUBLISHED")}
                    className="rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-3 py-1 font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đã lên ({selectedGroupIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() =>
                      void handleBulkColumnStatus("WAITING_APPROVAL")
                    }
                    className="rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 px-2.5 py-1 font-extrabold cursor-pointer"
                  >
                    Chờ duyệt
                  </button>
                </>
              )}

              <FilterSelectDropdown
                value=""
                onChange={(v) => {
                  if (!v) return;
                  void handleBulkRule(v as CommunityGroupRuleValue);
                }}
                ariaLabel="Đổi quy chế đăng"
                compact
                wrapperClassName="w-auto inline-block"
                buttonClassName="rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white px-2.5 py-1 text-xs font-bold"
                chevronClassName="text-white/80"
                options={[
                  { value: "", label: "Đổi quy chế..." },
                  { value: "OPEN", label: "⚡ Đăng luôn" },
                  { value: "APPROVAL_REQUIRED", label: "⏳ Chờ duyệt" },
                  { value: "COMMENT_ONLY", label: "💬 Chỉ đi cmt" },
                  { value: "ADMIN_ONLY", label: "🔒 Chỉ Admin" },
                ]}
              />

              <FilterSelectDropdown
                value=""
                onChange={(v) => {
                  if (!v) return;
                  void handleBulkHealth(v as CommunityGroupHealthValue);
                }}
                ariaLabel="Đổi tình trạng group"
                compact
                wrapperClassName="w-auto inline-block"
                buttonClassName="rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white px-2.5 py-1 text-xs font-bold"
                chevronClassName="text-white/80"
                options={[
                  { value: "", label: "Đổi tình trạng..." },
                  { value: "HEALTHY", label: "Hoạt động tốt" },
                  { value: "WATCH", label: "Duyệt khó" },
                  { value: "RESTRICTED", label: "Bị chặn / Khóa" },
                  { value: "PAUSED", label: "Tạm dừng" },
                ]}
              />

              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setRemoveGroupIds([...selectedGroupIds])}
                className="rounded-xl bg-rose-500/90 hover:bg-rose-500 text-white px-2.5 py-1 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Gỡ
              </button>
            </div>
          </div>
        )}
      </div>

      {/* BẢNG MA TRẬN SIÊU THOÁNG (1 màn hình duy nhất cho mọi thao tác) */}
      {loading ? (
        <div className="clay-card rounded-[24px] p-8 text-center text-xs font-semibold text-slate-500">
          Đang tải Bảng Đăng Group...
        </div>
      ) : groups.length === 0 ? (
        <div className="clay-card rounded-[26px] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-100 to-teal-100 text-teal-700 flex items-center justify-center mx-auto">
            <Table2 className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="font-display text-base font-black text-slate-900">
              Chưa có Group nào trong dự án
            </h3>
            <p className="text-xs text-slate-500">
              Thêm các <strong>FB Admin</strong>, <strong>FB Seeding</strong>{" "}
              hoặc <strong>Group Zalo</strong> để bắt đầu đăng bài &amp; theo dõi trạng thái ngay trên 1 bảng duy nhất.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setBulkImportOpen(true)}
              className="clay-btn-ocean rounded-2xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Dán danh sách từ Excel
            </button>
            <button
              type="button"
              onClick={() => setGroupEditorState({ open: true, group: null })}
              className="clay-pill rounded-2xl px-4 py-2 text-xs font-extrabold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-teal-600" />
              Thêm 1 Group
            </button>
            <button
              type="button"
              data-testid="matrix-seed-sample-groups-btn"
              disabled={seedingSamples}
              onClick={() => void handleSeedSampleGroups()}
              className="rounded-2xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {seedingSamples ? "Đang tạo..." : "Tạo 3 Group mẫu"}
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`space-y-3.5 ${
            fullscreen ? "flex-1 min-h-0 overflow-y-auto pr-0.5" : ""
          }`}
        >
          {/* KHUNG MÀU 1 (Xanh lá): GROUP ĐĂNG LUÔN */}
          {(ruleFilter === "ALL" || ruleFilter === "OPEN") &&
            renderMatrixSectionCard({
              sectionKey: "OPEN",
              title: "Group Đăng Luôn",
              subtitle: "Đăng xong lên ngay, có link liền",
              sectionGroups: groupedSections.openList,
              frameClass: "border-emerald-300/95",
              emptyFrameClass: "border-emerald-200 bg-emerald-50/25",
              headerBgClass:
                "bg-gradient-to-r from-emerald-50 via-teal-50/70 to-emerald-50/30 border-emerald-200/80",
              titleClass: "text-emerald-900",
              badgeClass:
                "bg-emerald-100 text-emerald-800 border border-emerald-200",
              theadBgClass: "bg-emerald-50/45",
              leftBorderAccentClass: "border-l-emerald-500",
              runBtnClass: "bg-emerald-600 hover:bg-emerald-700 text-white",
              icon: <Zap className="w-4 h-4 text-emerald-600 fill-emerald-200" />,
              emptyHint:
                "Chưa có group Đăng luôn khớp bộ lọc — đổi quy chế trên dòng group hoặc thêm mới bên dưới.",
              showAddColInHeader: true,
            })}

          {/* KHUNG MÀU 2 (Vàng cam): GROUP CHỜ DUYỆT */}
          {(ruleFilter === "ALL" || ruleFilter === "APPROVAL_REQUIRED") &&
            renderMatrixSectionCard({
              sectionKey: "APPROVAL_REQUIRED",
              title: "Group Chờ Duyệt",
              subtitle: "Cần gửi sớm để chờ Admin nhóm phê duyệt",
              sectionGroups: groupedSections.approvalList,
              frameClass: "border-amber-300/95",
              emptyFrameClass: "border-amber-200 bg-amber-50/25",
              headerBgClass:
                "bg-gradient-to-r from-amber-50 via-orange-50/60 to-amber-50/30 border-amber-200/80",
              titleClass: "text-amber-900",
              badgeClass:
                "bg-amber-100 text-amber-800 border border-amber-200",
              theadBgClass: "bg-amber-50/45",
              leftBorderAccentClass: "border-l-amber-500",
              runBtnClass: "bg-amber-500 hover:bg-amber-600 text-white",
              icon: <Clock className="w-4 h-4 text-amber-600" />,
              emptyHint:
                "Chưa có group Chờ duyệt khớp bộ lọc — đổi quy chế trên dòng group hoặc thêm mới bên dưới.",
              showAddColInHeader:
                ruleFilter === "APPROVAL_REQUIRED" ||
                groupedSections.openList.length === 0,
            })}

          {/* KHUNG PHỤ (Tím — chỉ hiện khi có group Chỉ cmt / Chỉ Admin) */}
          {(ruleFilter === "ALL" || ruleFilter === "OTHER") &&
            groupedSections.otherList.length > 0 &&
            renderMatrixSectionCard({
              sectionKey: "OTHER",
              title: "Group Chỉ Cmt / Chỉ Admin",
              subtitle: "Nhóm chủ yếu đi comment seeding hoặc chỉ QTV đăng",
              sectionGroups: groupedSections.otherList,
              frameClass: "border-violet-200/95",
              emptyFrameClass: "border-violet-200 bg-violet-50/20",
              headerBgClass:
                "bg-gradient-to-r from-violet-50 via-purple-50/50 to-white border-violet-200/80",
              titleClass: "text-violet-900",
              badgeClass:
                "bg-violet-100 text-violet-800 border border-violet-200",
              theadBgClass: "bg-violet-50/40",
              leftBorderAccentClass: "border-l-violet-400",
              runBtnClass: "bg-violet-600 hover:bg-violet-700 text-white",
              icon: <MessageCircle className="w-4 h-4 text-violet-600" />,
              emptyHint: "",
              showAddColInHeader: ruleFilter === "OTHER",
            })}

          {/* Thanh Thêm nhanh 1 Group (chọn sẵn Đăng luôn / Chờ duyệt) */}
          <div className="clay-card rounded-[18px] px-3.5 py-2.5">
            <form
              onSubmit={handleQuickAddGroup}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                data-testid="matrix-quick-group-name-input"
                value={quickGroupName}
                onChange={(e) => setQuickGroupName(e.target.value)}
                placeholder="+ Thêm nhanh Group mới (nhập tên + Enter)..."
                className="flex-1 min-w-[220px] max-w-sm rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white px-3 py-1.5 text-xs font-semibold focus:border-teal-500 focus:outline-none"
              />
              <FilterSelectDropdown
                value={quickGroupType}
                onChange={(v) => {
                  const nextType = v as CommunityGroupTypeValue;
                  setQuickGroupType(nextType);
                  setQuickGroupRule(
                    nextType === "FB_SEEDING" ? "APPROVAL_REQUIRED" : "OPEN"
                  );
                }}
                ariaLabel="Loại group"
                compact
                wrapperClassName="w-auto inline-block"
                buttonClassName="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                options={[
                  { value: "FB_ADMIN", label: "FB Admin" },
                  { value: "FB_SEEDING", label: "FB Seeding" },
                  { value: "ZALO", label: "Zalo" },
                ]}
              />
              <FilterSelectDropdown
                value={quickGroupRule}
                onChange={(v) =>
                  setQuickGroupRule(v as CommunityGroupRuleValue)
                }
                ariaLabel="Quy chế đăng bài"
                compact
                wrapperClassName="w-auto inline-block"
                buttonClassName={`rounded-xl border px-2.5 py-1.5 text-xs font-extrabold ${
                  quickGroupRule === "OPEN"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : quickGroupRule === "APPROVAL_REQUIRED"
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-slate-200 bg-white text-slate-700"
                }`}
                options={[
                  { value: "OPEN", label: "⚡ Đăng luôn" },
                  { value: "APPROVAL_REQUIRED", label: "⏳ Chờ duyệt" },
                  { value: "COMMENT_ONLY", label: "💬 Chỉ đi cmt" },
                  { value: "ADMIN_ONLY", label: "🔒 Chỉ Admin" },
                ]}
              />
              <button
                type="submit"
                data-testid="matrix-quick-group-submit"
                disabled={addingQuickGroup || !quickGroupName.trim()}
                className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-3.5 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-40"
              >
                {addingQuickGroup ? "..." : "+ Thêm Group"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Popover ghi nhận Cmt Seeding 2 chạm ngay tại dòng Group */}
      {cmtPopover &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[130]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setCmtPopover(null);
            }}
          >
            <div
              data-testid="quick-cmt-popover"
              style={{ top: cmtPopover.top, left: cmtPopover.left, width: 310 }}
              className="fixed clay-popover rounded-[22px] p-3.5 space-y-2.5 text-xs shadow-xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold text-slate-900 truncate">
                  💬 Cmt Seeding · {cmtPopover.group.name}
                </div>
                <button
                  type="button"
                  onClick={() => setCmtPopover(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <form onSubmit={handleQuickRowComment} className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={500}
                    data-testid="quick-cmt-count-input"
                    value={quickCmtCount}
                    onChange={(e) => setQuickCmtCount(e.target.value)}
                    className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-extrabold text-center focus:border-violet-500 focus:outline-none"
                    title="Số lượng comment"
                  />
                  <input
                    type="text"
                    data-testid="quick-cmt-note-input"
                    value={quickCmtNote}
                    onChange={(e) => setQuickCmtNote(e.target.value)}
                    placeholder="Nhập nội dung comment..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="quick-cmt-submit-btn"
                    disabled={savingQuickCmt}
                    className="rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-2.5 py-1.5 font-extrabold cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {savingQuickCmt ? "..." : "+ Lưu"}
                  </button>
                </div>
              </form>

              {(commentsByGroupId.get(cmtPopover.group.id) ?? []).length > 0 && (
                <div className="pt-2 border-t border-slate-100 max-h-36 overflow-y-auto space-y-1">
                  {(commentsByGroupId.get(cmtPopover.group.id) ?? [])
                    .slice(0, 6)
                    .map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-violet-50/60 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-black text-violet-800 mr-1.5">
                            +{log.commentCount}
                          </span>
                          <span className="font-mono text-slate-400 text-[10px]">
                            {log.loggedDate}
                          </span>
                          {log.note && (
                            <div className="text-slate-600 truncate">
                              {log.note}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSingleComment(log.id)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          title="Xóa"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Popup chi tiết Ô (Group × Bài viết) & Chế độ Chạy Seeding liên tục */}
      <GroupMatrixCellDrawer
        open={Boolean(
          runnerState?.isCompleted || (activeGroup && activeColumn)
        )}
        onClose={() => {
          setRunnerState(null);
          setActiveCell(null);
        }}
        projectId={projectId}
        group={activeGroup}
        column={activeColumn}
        dispatch={activeDispatch}
        cellComments={activeCellComments}
        commentTemplates={
          activeColumn ? commentTemplatesByColumn[activeColumn.key] ?? [] : []
        }
        users={users}
        currentUserId={currentUserId}
        recentAccounts={recentAccounts}
        runner={runnerControls}
        remainingInColumnCount={remainingInActiveColumnCount}
        onStartRunnerFromCell={
          activeColumn && activeGroup
            ? () =>
                startPostSeedingRunner(activeColumn, {
                  startGroupId: activeGroup.id,
                })
            : undefined
        }
        onBundleChange={onBundleChange}
        onOpenPostEditor={onOpenPostEditor}
      />

      {/* 3 Modals quản lý Group ngay tại chỗ */}
      <GroupEditorModal
        open={groupEditorState.open}
        onClose={() => setGroupEditorState({ open: false, group: null })}
        projectId={projectId}
        editingGroup={groupEditorState.group}
        defaultType={typeFilter === "ALL" ? "FB_SEEDING" : typeFilter}
        users={users}
        currentUserId={currentUserId}
        onBundleChange={onBundleChange}
        onRequestRemove={(g) => setRemoveGroupIds([g.id])}
      />

      <GroupBulkImportModal
        open={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        projectId={projectId}
        defaultType={typeFilter === "ALL" ? "FB_SEEDING" : typeFilter}
        currentUserId={currentUserId}
        onBundleChange={onBundleChange}
      />

      <GroupSharedPickerModal
        open={sharedPickerOpen}
        onClose={() => setSharedPickerOpen(false)}
        projectId={projectId}
        sharedGroups={sharedGroups}
        onBundleChange={onBundleChange}
      />

      <ConfirmDeleteModal
        open={Boolean(removeGroupIds && removeGroupIds.length > 0)}
        itemName={`${removeGroupIds?.length ?? 0} group khỏi dự án này`}
        description="Nếu group đang dùng ở dự án khác, dữ liệu ở dự án khác vẫn giữ nguyên."
        confirmLabel="Gỡ khỏi dự án"
        loading={removingGroups}
        onCancel={() => setRemoveGroupIds(null)}
        onConfirm={() => void handleConfirmRemoveGroups()}
      />
    </div>
  );

  if (fullscreen && typeof document !== "undefined") {
    return createPortal(content, document.body);
  }
  return content;
}
