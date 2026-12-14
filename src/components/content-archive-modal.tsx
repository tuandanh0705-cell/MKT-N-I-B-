"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Calendar,
  Eye,
  Loader2,
  PenLine,
  Search,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import { ConfirmDeleteModal } from "@/components/confirm-delete-modal";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import {
  deriveDefaultFormat,
  getContentRouteMeta,
  getContentStatusDisplay,
  getPostFormatMeta,
} from "@/lib/content-plan";
import { formatVnDateTime, getVnDateString, getVnTimeString } from "@/lib/dates";
import { formatTaskAssigneesLabel } from "@/lib/task-assignees";
import { softDeleteTasksByIds } from "@/lib/task-delete";
import {
  DEFAULT_ENABLED_CHANNELS,
  isTaskInChannel,
  type ProjectChannelKey,
} from "@/lib/tiktok-plan";
import type { SimpleProject, TaskItem } from "@/types/crm";

interface ContentArchiveModalProps {
  open: boolean;
  project: SimpleProject;
  syncTick?: number;
  activeChannel?: ProjectChannelKey;
  enabledChannels?: ProjectChannelKey[];
  onClose: () => void;
  onRestored: (restoredTasks: TaskItem[]) => void;
  onCountSync?: (count: number) => void;
  onOpenEditor: (task: TaskItem) => void;
}

export function ContentArchiveModal({
  open,
  project,
  syncTick = 0,
  activeChannel,
  enabledChannels = DEFAULT_ENABLED_CHANNELS,
  onClose,
  onRestored,
  onCountSync,
  onOpenEditor,
}: ContentArchiveModalProps) {
  const { showToast } = useToast();
  const [items, setItems] = useState<TaskItem[]>([]);
  const [reqKey, setReqKey] = useState(open ? 1 : 0);
  const [loadedReqKey, setLoadedReqKey] = useState(0);
  const [prevOpenSig, setPrevOpenSig] = useState(`${open ? "1" : "0"}:${syncTick}:${project.id}`);
  const currentOpenSig = `${open ? "1" : "0"}:${syncTick}:${project.id}`;
  if (currentOpenSig !== prevOpenSig) {
    setPrevOpenSig(currentOpenSig);
    if (open) {
      setReqKey((k) => k + 1);
    }
  }
  const loading = open && loadedReqKey !== reqKey;
  const [acting, setActing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[] | null>(
    null
  );

  useEffect(() => {
    if (!open || reqKey === 0) return;
    let active = true;
    const currentKey = reqKey;
    fetch(`/api/tasks/archive?projectId=${encodeURIComponent(project.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const rawList = Array.isArray(data?.tasks)
          ? (data.tasks as TaskItem[])
          : [];
        const scopedList = activeChannel
          ? rawList.filter((t) =>
              isTaskInChannel(t, activeChannel, enabledChannels)
            )
          : rawList;
        setItems(scopedList);
        setSelectedIds([]);
        if (!activeChannel) {
          onCountSync?.(rawList.length);
        }
      })
      .catch(() => {
        if (active) {
          showToast("Không tải được dữ liệu Kho lưu trữ.", "error");
        }
      })
      .finally(() => {
        if (active) setLoadedReqKey(currentKey);
      });
    return () => {
      active = false;
    };
  }, [open, project.id, reqKey, onCountSync, showToast, activeChannel, enabledChannels]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleteConfirmIds) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, deleteConfirmIds]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((t) => {
      if (statusFilter !== "ALL") {
        if (statusFilter === "AIRED") {
          if (!t.isAired && t.status !== "PUBLISHED") return false;
        } else if (t.status !== statusFilter) {
          return false;
        }
      }
      if (q) {
        const hit =
          t.title.toLowerCase().includes(q) ||
          (t.caption || "").toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q) ||
          (t.contentAngle || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [items, searchQuery, statusFilter]);

  if (!open) return null;

  const filteredIdSet = new Set(filteredItems.map((t) => t.id));
  const selectedVisibleIds = selectedIds.filter((id) => filteredIdSet.has(id));
  const allFilteredSelected =
    filteredItems.length > 0 &&
    selectedVisibleIds.length === filteredItems.length;

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      const next = new Set(selectedIds);
      for (const item of filteredItems) next.add(item.id);
      setSelectedIds(Array.from(next));
    }
  }

  async function handleUnarchive(ids: string[]) {
    if (ids.length === 0 || acting) return;
    setActing(true);
    try {
      const res = await fetch("/api/tasks/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UNARCHIVE", taskIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không hiện lại được bài viết.", "error");
        return;
      }
      const restoredIds = new Set<string>(data.restoredIds ?? ids);
      const restoredTasks = (data.restoredTasks ?? []) as TaskItem[];
      const nextItems = items.filter((t) => !restoredIds.has(t.id));
      setItems(nextItems);
      setSelectedIds((prev) => prev.filter((id) => !restoredIds.has(id)));
      onCountSync?.(nextItems.length);
      onRestored(restoredTasks);
      window.dispatchEvent(new CustomEvent("reviews-count-updated"));
      showToast(
        restoredIds.size === 1
          ? "Đã hiện lại bài viết về Nội dung chi tiết!"
          : `Đã hiện lại ${restoredIds.size} bài viết về Nội dung chi tiết!`
      );
    } catch {
      showToast("Lỗi kết nối khi hiện lại bài viết.", "error");
    } finally {
      setActing(false);
    }
  }

  async function handleUnarchiveAll() {
    if (items.length === 0 || acting) return;
    setActing(true);
    try {
      const res = await fetch("/api/tasks/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UNARCHIVE_ALL", projectId: project.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không hiện lại được toàn bộ bài viết.", "error");
        return;
      }
      const restoredTasks = (data.restoredTasks ?? []) as TaskItem[];
      setItems([]);
      setSelectedIds([]);
      onCountSync?.(0);
      onRestored(restoredTasks);
      window.dispatchEvent(new CustomEvent("reviews-count-updated"));
      showToast(
        `Đã hiện lại toàn bộ ${data.restoredCount ?? restoredTasks.length} bài viết về Nội dung chi tiết!`
      );
    } catch {
      showToast("Lỗi kết nối khi hiện lại toàn bộ bài viết.", "error");
    } finally {
      setActing(false);
    }
  }

  async function handleDeleteArchived(ids: string[]) {
    if (ids.length === 0 || acting) return;
    setActing(true);
    try {
      const { deletedIds } = await softDeleteTasksByIds(ids);
      const removed = new Set(deletedIds);
      const nextItems = items.filter((t) => !removed.has(t.id));
      setItems(nextItems);
      setSelectedIds((prev) => prev.filter((id) => !removed.has(id)));
      onCountSync?.(nextItems.length);
      if (deletedIds.length > 0) {
        window.dispatchEvent(new CustomEvent("reviews-count-updated"));
        showToast(`Đã chuyển ${deletedIds.length} bài viết sang Thùng rác.`);
      } else {
        showToast("Không xóa được bài viết đã chọn.", "error");
      }
    } finally {
      setActing(false);
      setDeleteConfirmIds(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />

      <div
        data-testid="content-archive-modal"
        className="relative z-10 w-full max-w-4xl max-h-[90vh] clay-modal rounded-[28px] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 text-white flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Archive className="w-4 h-4 text-amber-300 shrink-0" />
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Kho Lưu Trữ Bài Viết — {project.name}
              </h3>
              <span className="rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 px-2 py-0.5 text-[11px] font-black">
                {items.length} bài
              </span>
            </div>
            <p className="text-[11px] text-slate-300">
              Các bài viết đã ẩn khỏi bảng Nội dung chi tiết được cất riêng tại đây (an toàn, tách biệt hoàn toàn với Thùng rác và vẫn giữ nguyên số liệu báo cáo).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng Kho lưu trữ"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Bộ lọc & Thanh thao tác hàng loạt */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/80 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tiêu đề, mã bài, nội dung đã lưu trữ..."
                className="w-full h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs focus:border-amber-500 focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Mọi tình trạng</option>
              <option value="AIRED">Đã Air / Đăng</option>
              <option value="APPROVED_FINAL">Đã duyệt Final</option>
              <option value="WAITING_APPROVAL">Chờ Leader duyệt</option>
              <option value="REQUESTER_REVIEW">Chờ Order check</option>
              <option value="IN_PROGRESS">Đang viết</option>
              <option value="DRAFT">Nháp</option>
            </select>
          </div>

          {items.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  className="rounded border-slate-300 cursor-pointer accent-amber-600"
                />
                <span>
                  Chọn tất cả ({selectedVisibleIds.length} / {filteredItems.length})
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {selectedVisibleIds.length > 0 ? (
                  <>
                    <button
                      type="button"
                      data-testid="unarchive-selected-btn"
                      disabled={acting}
                      onClick={() => void handleUnarchive(selectedVisibleIds)}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      Hiện lại đã chọn ({selectedVisibleIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => setDeleteConfirmIds(selectedVisibleIds)}
                      className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Chuyển Thùng rác ({selectedVisibleIds.length})
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="unarchive-all-btn"
                    disabled={acting}
                    onClick={() => void handleUnarchiveAll()}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    Hiện lại toàn bộ ({items.length})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Danh sách bài viết trong Kho lưu trữ */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5 bg-slate-50/40">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-amber-600" />
              <span>Đang mở Kho lưu trữ bài viết...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <Archive className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-700">
                {items.length === 0
                  ? "Kho lưu trữ đang trống"
                  : "Không tìm thấy bài viết khớp bộ lọc"}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {items.length === 0
                  ? 'Bật "Chế độ ẩn" ngay trên thanh công cụ Nội dung chi tiết để chọn và cất gọn các bài viết cũ hoặc bài tạm hoãn vào đây.'
                  : "Thử xóa từ khóa tìm kiếm hoặc chọn Mọi tình trạng."}
              </p>
            </div>
          ) : (
            filteredItems.map((t) => {
              const isSelected = selectedIds.includes(t.id);
              const statusMeta = getContentStatusDisplay(t.status, t.isAired);
              const routeMeta = getContentRouteMeta(t.contentAngle);
              const formatMeta = getPostFormatMeta(deriveDefaultFormat(t));
              const pubDateStr = t.scheduledPublishAt
                ? `${getVnDateString(new Date(t.scheduledPublishAt))
                    .split("-")
                    .reverse()
                    .join("/")} ${getVnTimeString(t.scheduledPublishAt, "09:00")}`
                : "Chưa xếp lịch";
              const picLabel = formatTaskAssigneesLabel(t) || "Chưa gán PIC";

              return (
                <div
                  key={t.id}
                  data-testid={`archived-post-card-${t.code}`}
                  className={`rounded-2xl border bg-white p-3.5 transition ${
                    isSelected
                      ? "border-amber-400 bg-amber-50/40 shadow-xs"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(t.id)}
                      aria-label={`Chọn ${t.title}`}
                      className="mt-1 rounded border-slate-300 w-4 h-4 cursor-pointer shrink-0 accent-amber-600"
                    />

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                          {t.code}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          <PlatformLogo platform={t.platform} size="xs" />
                          {t.platform}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${formatMeta.badgeClass}`}
                        >
                          {formatMeta.label}
                        </span>
                        {t.contentAngle && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${routeMeta.badgeClass}`}
                          >
                            {routeMeta.label}
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="text-sm font-extrabold text-slate-900 leading-snug">
                        {t.title}
                      </div>

                      {t.caption?.trim() && (
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {t.caption}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          Ngày đăng: <strong className="text-slate-700">{pubDateStr}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <UserIcon className="w-3 h-3 text-slate-400" />
                          PIC: <strong className="text-slate-700">{picLabel}</strong>
                        </span>
                        {t.archivedAt && (
                          <span className="text-amber-700 font-medium">
                            Đã ẩn {formatVnDateTime(t.archivedAt)}
                            {t.archivedBy?.name ? ` bởi ${t.archivedBy.name}` : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenEditor(t)}
                        className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <PenLine className="w-3 h-3" />
                        Xem / Sửa
                      </button>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleUnarchive([t.id])}
                        title="Hiện lại bài viết này về bảng Nội dung chi tiết"
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Hiện lại
                      </button>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => setDeleteConfirmIds([t.id])}
                        title="Chuyển bài này sang Thùng rác"
                        className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 p-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Hiển thị <strong>{filteredItems.length}</strong> / {items.length} bài trong Kho lưu trữ
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 px-4 py-1.5 text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>

      <ConfirmDeleteModal
        open={Boolean(deleteConfirmIds && deleteConfirmIds.length > 0)}
        loading={acting}
        itemName={
          deleteConfirmIds && deleteConfirmIds.length > 1
            ? `${deleteConfirmIds.length} bài viết trong Kho lưu trữ`
            : items.find((p) => p.id === deleteConfirmIds?.[0])?.title ||
              "bài viết này"
        }
        description="Bài viết sẽ được chuyển từ Kho lưu trữ sang Thùng rác (vẫn có thể khôi phục trong Thùng rác)."
        onCancel={() => setDeleteConfirmIds(null)}
        onConfirm={() => {
          if (deleteConfirmIds) void handleDeleteArchived(deleteConfirmIds);
        }}
      />
    </div>
  );
}
