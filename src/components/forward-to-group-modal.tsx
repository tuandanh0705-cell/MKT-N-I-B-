"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CheckCircle2,
  Download,
  Forward,
  Image as ImageIcon,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import { isNoProjectSlug } from "@/lib/constants";
import { getContentStatusDisplay } from "@/lib/content-plan";
import type { TaskStatus } from "@/generated/prisma/client";
import type { SimpleProject, TaskItem } from "@/types/crm";

/* ============================================================================
 * 1. MODAL CHIỀU ĐẨY ĐI (PUSH): Đẩy 1 bài viết sang Group & Seeding của 1 hoặc nhiều dự án
 * ========================================================================== */

interface PushPostToGroupModalProps {
  open: boolean;
  onClose: () => void;
  sourceTask: TaskItem | null;
  currentProjectId: string;
  projects: SimpleProject[];
  onForwarded: (result: {
    createdTasks: TaskItem[];
    targetProjectIds: string[];
    enabledGroupChannelProjectIds: string[];
  }) => void;
}

export function PushPostToGroupModal(props: PushPostToGroupModalProps) {
  if (!props.open || !props.sourceTask || typeof document === "undefined") {
    return null;
  }
  return (
    <PushPostToGroupModalInner
      key={props.sourceTask.id}
      {...props}
      sourceTask={props.sourceTask}
    />
  );
}

function PushPostToGroupModalInner({
  onClose,
  sourceTask,
  currentProjectId,
  projects,
  onForwarded,
}: Omit<PushPostToGroupModalProps, "open" | "sourceTask"> & {
  sourceTask: TaskItem;
}) {
  const { showToast } = useToast();
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [alreadyForwardedProjectIds, setAlreadyForwardedProjectIds] = useState<
    string[]
  >([]);
  const [loadingCheck, setLoadingCheck] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [preserveApproved, setPreserveApproved] = useState(true);

  const sourceIsAlreadyGroup =
    sourceTask.platform.toLowerCase().includes("group") ||
    sourceTask.platform.toLowerCase().includes("seeding");

  const sourceIsApproved =
    sourceTask.status === "APPROVED_FINAL" ||
    sourceTask.status === "PUBLISHED" ||
    sourceTask.status === "DONE";

  // Sắp xếp danh sách dự án đích: dự án hiện tại lên đầu (nếu bài chưa ở Group & Seeding), sau đó các dự án khác
  const targetOptions = useMemo(() => {
    return projects
      .filter((p) => {
        if (p.slug === "don-ngoai-team" || isNoProjectSlug(p.slug)) return false;
        // Nếu bài gốc đã nằm trong Group & Seeding của chính dự án đó -> không cần đẩy lại vào chính nó
        if (sourceIsAlreadyGroup && p.id === sourceTask.project.id) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.id === sourceTask.project.id) return -1;
        if (b.id === sourceTask.project.id) return 1;
        return a.name.localeCompare(b.name, "vi");
      });
  }, [projects, sourceTask, sourceIsAlreadyGroup]);

  useEffect(() => {
    let active = true;

    fetch(
      `/api/tasks/forward-to-group?sourceTaskId=${encodeURIComponent(sourceTask.id)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const already: string[] = Array.isArray(data.forwardedProjectIds)
          ? data.forwardedProjectIds
          : [];
        setAlreadyForwardedProjectIds(already);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCheck(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [sourceTask.id, onClose]);

  const alreadySet = new Set(alreadyForwardedProjectIds);
  const statusMeta = getContentStatusDisplay(
    sourceTask.status,
    sourceTask.isAired
  );

  function toggleProject(pid: string) {
    if (alreadySet.has(pid)) return;
    setSelectedProjectIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  }

  async function handleSubmit() {
    if (!sourceTask || selectedProjectIds.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/tasks/forward-to-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceTaskIds: [sourceTask.id],
          targetProjectIds: selectedProjectIds,
          preserveApprovedStatus: preserveApproved,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không chuyển tiếp được bài viết.", "error");
        return;
      }
      const created: TaskItem[] = Array.isArray(data.tasks) ? data.tasks : [];
      const enabledIds: string[] = Array.isArray(
        data.enabledGroupChannelProjectIds
      )
        ? data.enabledGroupChannelProjectIds
        : [];
      const targetNames = selectedProjectIds
        .map((pid) => projects.find((p) => p.id === pid)?.name)
        .filter(Boolean)
        .join(", ");

      onForwarded({
        createdTasks: created.filter((t) => t.project.id === currentProjectId),
        targetProjectIds: selectedProjectIds,
        enabledGroupChannelProjectIds: enabledIds,
      });
      showToast(
        created.length > 0
          ? `Đã chuyển tiếp "${sourceTask.title}" sang Group & Seeding (${targetNames})!`
          : "Bài viết này đã có sẵn trong Group & Seeding của dự án đã chọn.",
        created.length > 0 ? "success" : "info"
      );
      onClose();
    } catch {
      showToast("Lỗi kết nối khi chuyển tiếp bài viết.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      data-testid="push-to-group-modal"
      className="fixed inset-0 z-[140] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[88vh] bg-white rounded-[26px] shadow-2xl border border-teal-100 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-teal-100/80 bg-gradient-to-r from-[#F0FDFA] via-[#FFFDF7] to-[#EFF6FF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-2xl bg-teal-600 text-white inline-flex items-center justify-center shrink-0 shadow-xs">
              <Forward className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-black text-slate-900">
                Chuyển tiếp sang Group &amp; Seeding
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Tạo bản sao độc lập kèm đủ ảnh/ấn phẩm &amp; giữ nguồn bài gốc
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Card bài gốc */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
                style={{ backgroundColor: sourceTask.project.color }}
              >
                {sourceTask.project.name}
              </span>
              <span className="font-mono text-[10.5px] font-bold text-slate-500">
                {sourceTask.code}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                <PlatformLogo platform={sourceTask.platform} size="xs" />
                {sourceTask.platform}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
              {sourceTask.assets.length > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 px-2 py-0.5 text-[10px] font-bold">
                  <ImageIcon className="w-2.5 h-2.5" />
                  {sourceTask.assets.length} ảnh/link
                </span>
              )}
            </div>
            <div className="font-extrabold text-slate-900 leading-snug">
              {sourceTask.title}
            </div>
            {sourceTask.caption && (
              <p className="text-[11px] text-slate-600 line-clamp-2 whitespace-pre-line">
                {sourceTask.caption}
              </p>
            )}
          </div>

          {/* Chọn dự án đích */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-800">
                Chọn dự án đích (nhận vào Group &amp; Seeding)
              </span>
              {loadingCheck && (
                <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Kiểm tra...
                </span>
              )}
            </div>

            {targetOptions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-slate-400">
                Không có dự án đích nào khả dụng.
              </div>
            ) : (
              <div className="space-y-1.5">
                {targetOptions.map((proj) => {
                  const isAlready = alreadySet.has(proj.id);
                  const isSelected = selectedProjectIds.includes(proj.id);
                  const isSameProject = proj.id === sourceTask.project.id;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      disabled={isAlready}
                      data-testid={`push-target-project-${proj.slug}`}
                      onClick={() => toggleProject(proj.id)}
                      className={`w-full rounded-2xl border px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition ${
                        isAlready
                          ? "bg-slate-50 border-slate-200 opacity-65 cursor-not-allowed"
                          : isSelected
                            ? "bg-teal-50/80 border-teal-400 ring-2 ring-teal-300/60 cursor-pointer"
                            : "bg-white border-slate-200 hover:border-teal-300 hover:bg-teal-50/30 cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                            isAlready
                              ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                              : isSelected
                                ? "bg-teal-600 border-teal-600 text-white"
                                : "border-slate-300 bg-white"
                          }`}
                        >
                          {(isSelected || isAlready) && (
                            <Check className="w-3 h-3" />
                          )}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: proj.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900 truncate">
                            {proj.name}
                          </div>
                          {isSameProject && (
                            <div className="text-[10.5px] font-semibold text-teal-700">
                              Chuyển sang Group &amp; Seeding của dự án này
                            </div>
                          )}
                        </div>
                      </div>

                      {isAlready ? (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[10px] font-extrabold shrink-0">
                          Đã có
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-bold text-slate-400 shrink-0">
                          Group &amp; Seeding
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {sourceIsApproved && (
            <label className="flex items-center gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveApproved}
                onChange={(e) => setPreserveApproved(e.target.checked)}
                className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="font-bold text-emerald-900">
                Giữ trạng thái &ldquo;Đã duyệt Final&rdquo; để rải Group ngay
              </span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/90 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500">
            {selectedProjectIds.length > 0
              ? `Đã chọn ${selectedProjectIds.length} dự án đích`
              : "Chọn ít nhất 1 dự án đích"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              data-testid="push-to-group-submit-btn"
              disabled={selectedProjectIds.length === 0 || submitting}
              onClick={() => void handleSubmit()}
              className="clay-btn-ocean rounded-2xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Forward className="w-3.5 h-3.5" />
              )}
              {submitting ? "Đang chuyển..." : "Chuyển sang Group"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ============================================================================
 * 2. MODAL CHIỀU KÉO VỀ (PULL): Đứng ngay tại Group & Seeding lấy 1 hoặc nhiều bài từ dự án khác
 * ========================================================================== */

interface PullCandidateItem {
  id: string;
  code: string;
  title: string;
  captionPreview: string;
  hasCaption: boolean;
  platform: string;
  postFormat: string | null;
  contentAngle: string | null;
  status: TaskStatus;
  isAired: boolean;
  assetsCount: number;
  mediaOrdersCount: number;
  project: {
    id: string;
    slug: string;
    name: string;
    color: string;
  };
  alreadyForwardedCode: string | null;
  updatedAt: string;
}

interface PullPostsToGroupModalProps {
  open: boolean;
  onClose: () => void;
  targetProject: { id: string; name: string; color: string };
  projects: SimpleProject[];
  onImported: (createdTasks: TaskItem[]) => void;
}

export function PullPostsToGroupModal(props: PullPostsToGroupModalProps) {
  if (!props.open || typeof document === "undefined") return null;
  return (
    <PullPostsToGroupModalInner
      key={props.targetProject.id}
      {...props}
    />
  );
}

function PullPostsToGroupModalInner({
  onClose,
  targetProject,
  projects,
  onImported,
}: Omit<PullPostsToGroupModalProps, "open">) {
  const { showToast } = useToast();
  const [sourceProjectId, setSourceProjectId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [quickFilter, setQuickFilter] = useState<"ALL" | "APPROVED" | "CAPTION">(
    "ALL"
  );
  const [items, setItems] = useState<PullCandidateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [preserveApproved, setPreserveApproved] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const filterProjects = useMemo(
    () =>
      projects
        .filter((p) => p.slug !== "don-ngoai-team")
        .sort((a, b) => {
          if (a.id === targetProject.id) return -1;
          if (b.id === targetProject.id) return 1;
          return a.name.localeCompare(b.name, "vi");
        }),
    [projects, targetProject.id]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setLoading(true);
      const qs = new URLSearchParams({ targetProjectId: targetProject.id });
      if (sourceProjectId) qs.set("sourceProjectId", sourceProjectId);
      if (searchText.trim()) qs.set("q", searchText.trim());
      fetch(`/api/tasks/forward-to-group?${qs.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active) return;
          setItems(Array.isArray(data?.items) ? data.items : []);
        })
        .catch(() => {
          if (active) setItems([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [targetProject.id, sourceProjectId, searchText]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (quickFilter === "APPROVED") {
        return (
          item.status === "APPROVED_FINAL" ||
          item.status === "PUBLISHED" ||
          item.status === "DONE"
        );
      }
      if (quickFilter === "CAPTION") {
        return item.hasCaption;
      }
      return true;
    });
  }, [items, quickFilter]);

  function toggleItem(id: string, disabled: boolean) {
    if (disabled) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleImport() {
    if (selectedIds.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/tasks/forward-to-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceTaskIds: selectedIds,
          targetProjectIds: [targetProject.id],
          preserveApprovedStatus: preserveApproved,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lấy được bài viết sang Group.", "error");
        return;
      }
      const created: TaskItem[] = Array.isArray(data.tasks) ? data.tasks : [];
      if (created.length > 0) {
        onImported(created);
        showToast(
          `Đã đưa ${created.length} bài viết vào Group & Seeding (${targetProject.name})!`
        );
      } else {
        showToast("Các bài đã chọn đã có sẵn trong Group & Seeding rồi.", "info");
      }
      onClose();
    } catch {
      showToast("Lỗi kết nối khi lấy bài viết.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      data-testid="pull-to-group-modal"
      className="fixed inset-0 z-[140] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-[28px] shadow-2xl border border-teal-100 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-teal-100/80 bg-gradient-to-r from-[#F0FDFA] via-[#FFFDF7] to-[#EFF6FF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-teal-600 to-sky-600 text-white inline-flex items-center justify-center shrink-0 shadow-xs">
              <Download className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-base font-black text-slate-900">
                Lấy bài từ dự án khác sang Group &amp; Seeding
              </h3>
              <p className="text-[11px] text-slate-500">
                Đích đến:{" "}
                <strong className="text-teal-800">{targetProject.name}</strong> ·
                Tạo bản sao độc lập kèm đủ ảnh/ấn phẩm &amp; giữ nguồn bài gốc
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Bộ lọc gọn 1 hàng */}
        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2 text-xs shrink-0">
          <select
            data-testid="pull-source-project-select"
            value={sourceProjectId}
            onChange={(e) => setSourceProjectId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 focus:border-teal-500 focus:outline-none max-w-[220px]"
          >
            <option value="">Tất cả dự án</option>
            {filterProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === targetProject.id
                  ? `${p.name} (Fanpage / Kênh khác)`
                  : p.name}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-testid="pull-search-input"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm tiêu đề, mã bài hoặc nội dung..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 text-[11px] font-bold">
            {(
              [
                { k: "ALL", label: "Tất cả" },
                { k: "APPROVED", label: "Đã duyệt" },
                { k: "CAPTION", label: "Có caption" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setQuickFilter(opt.k)}
                className={`rounded-lg px-2.5 py-1 cursor-pointer transition ${
                  quickFilter === opt.k
                    ? "bg-teal-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Danh sách bài viết chọn nhiều */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2 text-xs">
          {loading ? (
            <div className="py-12 text-center text-slate-400 inline-flex items-center justify-center gap-2 w-full">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              Đang tải bài viết từ các dự án...
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-12 px-4 text-center text-slate-400">
              Không tìm thấy bài viết nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            visibleItems.map((item) => {
              const already = Boolean(item.alreadyForwardedCode);
              const checked = selectedIds.includes(item.id);
              const statusMeta = getContentStatusDisplay(
                item.status,
                item.isAired
              );
              const totalMedia = item.assetsCount + item.mediaOrdersCount;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={already}
                  data-testid={`pull-candidate-${item.id}`}
                  onClick={() => toggleItem(item.id, already)}
                  className={`w-full rounded-2xl border p-3.5 text-left flex items-start gap-3 transition ${
                    already
                      ? "bg-slate-50/80 border-slate-200 opacity-65 cursor-not-allowed"
                      : checked
                        ? "bg-teal-50/70 border-teal-400 ring-2 ring-teal-300/60 cursor-pointer"
                        : "bg-white border-slate-200 hover:border-teal-300 hover:bg-teal-50/20 cursor-pointer"
                  }`}
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                      already
                        ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                        : checked
                          ? "bg-teal-600 border-teal-600 text-white"
                          : "border-slate-300 bg-white"
                    }`}
                  >
                    {(checked || already) && <Check className="w-3 h-3" />}
                  </span>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
                        style={{ backgroundColor: item.project.color }}
                      >
                        {item.project.name}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold text-slate-500">
                        {item.code}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        <PlatformLogo platform={item.platform} size="xs" />
                        {item.platform}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {totalMedia > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 px-2 py-0.5 text-[10px] font-bold">
                          <ImageIcon className="w-2.5 h-2.5" />
                          {totalMedia} ấn phẩm
                        </span>
                      )}
                      {already && (
                        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[10px] font-extrabold">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã có ({item.alreadyForwardedCode})
                        </span>
                      )}
                    </div>

                    <div className="font-extrabold text-slate-900 leading-snug">
                      {item.title}
                    </div>
                    {item.captionPreview ? (
                      <p className="text-[11px] text-slate-500 line-clamp-2 whitespace-pre-line leading-relaxed">
                        {item.captionPreview}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">
                        (Bài chưa viết caption — có thể bổ sung sau khi đưa vào Group)
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={preserveApproved}
              onChange={(e) => setPreserveApproved(e.target.checked)}
              className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Giữ trạng thái &ldquo;Đã duyệt Final&rdquo; cho bài đã duyệt</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              data-testid="pull-to-group-submit-btn"
              disabled={selectedIds.length === 0 || submitting}
              onClick={() => void handleImport()}
              className="clay-btn-ocean rounded-2xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {submitting
                ? "Đang lấy bài..."
                : selectedIds.length > 0
                  ? `Đưa ${selectedIds.length} bài vào Group`
                  : "Chọn bài để đưa vào"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
