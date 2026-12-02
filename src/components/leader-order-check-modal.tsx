"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Link2,
  MessageSquareText,
  Phone,
  Send,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";
import { TASK_STATUS_META, TASK_TYPE_META } from "@/lib/constants";
import {
  formatVnDateTime,
  parseVnDateTimeLocalToIso,
  toVnDateTimeLocalValue,
} from "@/lib/dates";
import {
  EXTERNAL_PUBLIC_NOTE_PRESETS,
  buildPublicOrderTrackPath,
} from "@/lib/external-order";
import {
  VIDEO_ORDER_KIND_META,
  getItemVideoOrderKind,
  normalizeMediaBriefItems,
} from "@/lib/media-brief";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import { PirateAvatar } from "@/components/pirate-art";
import { useToast } from "@/components/toast-provider";
import type { CapacityItem, SimpleUser, TaskItem } from "@/types/crm";

interface LeaderOrderCheckModalProps {
  task: TaskItem | null;
  users: SimpleUser[];
  capacity?: CapacityItem[];
  onClose: () => void;
  onUpdated: (task: TaskItem) => void;
  onOpenFullDrawer?: (taskId: string) => void;
}

export function LeaderOrderCheckModal({
  task,
  users,
  capacity = [],
  onClose,
  onUpdated,
  onOpenFullDrawer,
}: LeaderOrderCheckModalProps) {
  const { showToast } = useToast();
  const [prevTaskKey, setPrevTaskKey] = useState(
    task ? `${task.id}:${task.status}:${getTaskAssigneeIds(task).join(",")}` : ""
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    task ? getTaskAssigneeIds(task) : []
  );
  const [dueAtDraft, setDueAtDraft] = useState(() =>
    task ? toVnDateTimeLocalValue(task.dueAt) : ""
  );
  const [publicNoteDraft, setPublicNoteDraft] = useState(
    () => task?.externalPublicNote || ""
  );
  const [checkedBrief, setCheckedBrief] = useState(false);
  const [checkedDeadline, setCheckedDeadline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentTaskKey = task
    ? `${task.id}:${task.status}:${getTaskAssigneeIds(task).join(",")}`
    : "";
  if (prevTaskKey !== currentTaskKey) {
    setPrevTaskKey(currentTaskKey);
    setSelectedIds(task ? getTaskAssigneeIds(task) : []);
    setDueAtDraft(task ? toVnDateTimeLocalValue(task.dueAt) : "");
    setPublicNoteDraft(task?.externalPublicNote || "");
    setCheckedBrief(false);
    setCheckedDeadline(false);
    setError(null);
  }

  const capacityByUserId = useMemo(
    () => new Map(capacity.map((c) => [c.userId, c])),
    [capacity]
  );

  const activeUsers = useMemo(
    () => users.filter((u) => u.isActive !== false),
    [users]
  );

  const { primaryGroup, secondaryGroup } = useMemo(() => {
    const isVid = task?.taskType === "MEDIA_VIDEO";
    const isImg = task?.taskType === "MEDIA_IMAGE";
    const priorityScopes = isVid
      ? new Set(["MEDIA_VIDEO", "CONTENT_EDIT", "MEDIA_DESIGN", "CONTENT_DESIGN"])
      : isImg
        ? new Set(["MEDIA_DESIGN", "CONTENT_DESIGN", "MEDIA_VIDEO", "CONTENT_EDIT"])
        : new Set(["CONTENT", "CONTENT_DESIGN", "CONTENT_EDIT", "WEB_ADS", "SUPPORT"]);

    return {
      primaryGroup: activeUsers.filter((u) => priorityScopes.has(u.departmentScope)),
      secondaryGroup: activeUsers.filter(
        (u) => !priorityScopes.has(u.departmentScope)
      ),
    };
  }, [activeUsers, task?.taskType]);

  if (!task) return null;

  const currentTask = task;
  const briefItems = normalizeMediaBriefItems(currentTask.mediaBriefItemsJson);
  const briefRefAssets = currentTask.assets.filter((a) => a.kind === "BRIEF_REF");
  const isVideo = currentTask.taskType === "MEDIA_VIDEO";
  const stMeta = TASK_STATUS_META[currentTask.status] ?? TASK_STATUS_META.DRAFT;
  const selectedSet = new Set(selectedIds);
  const needsApprove = currentTask.status === "BRIEF_REVIEW";

  function toggleMember(uid: string) {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  async function handleApproveAndAssign() {
    if (selectedIds.length === 0) {
      setError("Vui lòng chọn ít nhất 1 thành viên (PIC) trong team để giao đơn.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        assigneeIds: selectedIds,
        assigneeId: selectedIds[0] || null,
        ...(dueAtDraft
          ? { dueAt: parseVnDateTimeLocalToIso(dueAtDraft) }
          : {}),
      };
      if (needsApprove) {
        payload.action = "APPROVE_BRIEF";
      }
      if (currentTask.isOutsideDepartment) {
        payload.externalPublicNote =
          publicNoteDraft.trim() ||
          currentTask.externalPublicNote ||
          "Team MKT đã tiếp nhận yêu cầu và phân công nhân sự triển khai.";
      }

      const res = await fetch(`/api/tasks/${currentTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không lưu được phân công PIC.");
        return;
      }

      onUpdated(data.task);
      window.dispatchEvent(new Event("reviews-count-updated"));
      const picNames = users
        .filter((u) => selectedIds.includes(u.id))
        .map((u) => u.name)
        .join(", ");
      showToast(
        needsApprove
          ? `Đã duyệt đơn ${currentTask.code} & giao PIC cho ${picNames}!`
          : `Đã cập nhật PIC (${picNames}) cho đơn ${currentTask.code}!`
      );
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestMoreInfo() {
    setSaving(true);
    setError(null);
    try {
      const note =
        publicNoteDraft.trim() ||
        "Nhờ phòng ban bổ sung thêm tư liệu / nội dung chi tiết để Team MKT bắt đầu triển khai.";
      const res = await fetch(`/api/tasks/${currentTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUEST_EXTERNAL_INFO",
          externalPublicNote: note,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không gửi được phản hồi yêu cầu bổ sung.");
        return;
      }
      onUpdated(data.task);
      window.dispatchEvent(new Event("reviews-count-updated"));
      showToast(`Đã cập nhật yêu cầu bổ sung thông tin cho đơn ${currentTask.code}!`);
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  }

  function renderMemberChoice(u: SimpleUser) {
    const checked = selectedSet.has(u.id);
    const cap = capacityByUserId.get(u.id);
    return (
      <button
        key={u.id}
        type="button"
        data-testid={`check-modal-pic-${u.id}`}
        onClick={() => toggleMember(u.id)}
        className={`w-full rounded-xl border-2 px-3 py-2 text-left transition flex items-center justify-between gap-2 cursor-pointer ${
          checked
            ? "border-blue-500 bg-blue-50/90 shadow-2xs"
            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
              checked
                ? "bg-blue-600 border-blue-600 text-white"
                : "border-slate-300 bg-white"
            }`}
          >
            {checked && <Check className="w-3 h-3 stroke-[3]" />}
          </span>
          <PirateAvatar
            name={u.name}
            color={u.avatarColor}
            scope={u.departmentScope}
            pirateCharacter={u.pirateCharacter}
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 truncate">
              {u.name}
            </div>
            <div className="text-[10.5px] text-slate-500 truncate">
              {u.title}
            </div>
          </div>
        </div>

        {cap && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0 ${
              cap.status === "FULL"
                ? "bg-rose-100 text-rose-700"
                : cap.status === "NEAR_LIMIT"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {cap.limit
              ? `${cap.used}/${cap.limit} ${cap.unit}`
              : `${cap.activeTasksCount} việc`}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="leader-order-check-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#0B2545] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 text-[#0B2545] px-2 py-0.5 text-[11px] font-black">
                <ClipboardCheck className="w-3.5 h-3.5" />
                Leader Check Đơn &amp; Giao PIC
              </span>
              <span className="font-mono text-xs font-bold text-amber-200">
                {currentTask.code}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${stMeta.colorClass}`}
              >
                {stMeta.shortLabel}
              </span>
              {currentTask.isRushOrder && (
                <span className="rounded-full bg-rose-500 text-white px-2 py-0.5 text-[10.5px] font-extrabold">
                  ⚡ GẤP (&lt; 7 ngày)
                </span>
              )}
            </div>
            <h2 className="text-sm sm:text-base font-black truncate">
              {currentTask.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-xl hover:bg-white/15 text-slate-200 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body 2 cột: Trái Check nội dung đơn | Phải Chọn PIC & Duyệt */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* CỘT TRÁI: THÔNG TIN & BRIEF CHI TIẾT TỪNG ẢNH */}
          <div className="lg:col-span-7 p-4 sm:p-5 space-y-4 bg-slate-50/40">
            {/* Thông tin phòng ban đặt đơn */}
            {currentTask.isOutsideDepartment && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/80 p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-orange-950 inline-flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-orange-600" />
                    Thông tin phòng ban đặt đơn
                  </span>
                  <div className="flex items-center gap-1.5">
                    {currentTask.isRushOrder ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10.5px] font-extrabold text-rose-700">
                        <AlertTriangle className="w-3 h-3" />
                        Đặt gấp &lt; 7 ngày
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                        <ShieldCheck className="w-3 h-3" />
                        Đạt chuẩn D-7
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const path = buildPublicOrderTrackPath(currentTask.code);
                        const url =
                          typeof window !== "undefined"
                            ? `${window.location.origin}${path}`
                            : path;
                        navigator.clipboard?.writeText(url);
                        showToast("Đã copy link tra cứu gửi phòng ban!");
                      }}
                      className="rounded-lg border border-orange-300 bg-white hover:bg-orange-100 text-orange-900 px-2 py-0.5 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Link tra cứu
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded-lg bg-white border border-orange-200/70 px-2.5 py-1.5">
                    <div className="text-[10px] font-semibold text-slate-400">
                      Phòng ban
                    </div>
                    <div className="font-extrabold text-slate-900">
                      {currentTask.externalDepartment || "Phòng ban ngoài"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-orange-200/70 px-2.5 py-1.5">
                    <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                      <User className="w-3 h-3 text-orange-500" />
                      Người yêu cầu
                    </div>
                    <div className="font-bold text-slate-900">
                      {currentTask.externalSenderName || "Chưa ghi"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-orange-200/70 px-2.5 py-1.5 flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                        <Phone className="w-3 h-3 text-orange-500" />
                        Liên hệ
                      </div>
                      <div className="font-bold text-slate-900 truncate">
                        {currentTask.externalContact || "Chưa ghi"}
                      </div>
                    </div>
                    {currentTask.externalContact && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(
                            currentTask.externalContact || ""
                          );
                          showToast("Đã copy liên hệ!");
                        }}
                        className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tóm tắt nhanh quy cách */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-400">
                  Loại ấn phẩm
                </div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {TASK_TYPE_META[currentTask.taskType]?.label || currentTask.taskType}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-400">
                  Số lượng
                </div>
                <div className="font-extrabold text-blue-700 mt-0.5">
                  {currentTask.quantity}{" "}
                  {isVideo ? "video" : currentTask.taskType === "MEDIA_IMAGE" ? "ảnh" : "sp"}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-400">
                  Kênh dùng
                </div>
                <div className="font-bold text-slate-900 mt-0.5 truncate">
                  {currentTask.publishChannel || currentTask.platform}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-400">
                  Deadline gốc
                </div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {formatVnDateTime(currentTask.dueAt)}
                </div>
              </div>
            </div>

            {/* Brief chi tiết từng ảnh / video */}
            {briefItems.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Chi tiết từng {isVideo ? "video" : "ảnh"} ({briefItems.length})
                </div>
                <div className="space-y-2">
                  {briefItems.map((it, idx) => {
                    const vKind = isVideo ? getItemVideoOrderKind(it) : null;
                    return (
                      <div
                        key={it.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-slate-900">
                            {isVideo ? `Video #${idx + 1}` : `Ảnh #${idx + 1}`}
                            {vKind
                              ? ` • ${VIDEO_ORDER_KIND_META[vKind].shortLabel}`
                              : ""}
                          </span>
                          <span className="rounded-full bg-sky-50 border border-sky-200 text-sky-800 px-2 py-0.5 text-[11px] font-bold">
                            Kích thước: {it.ratio}
                          </span>
                        </div>
                        {it.content && (
                          <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                            {it.content}
                          </p>
                        )}
                        {it.sampleUrl && (
                          <div className="text-[11px] pt-1 border-t border-slate-100">
                            <span className="font-semibold text-slate-500">
                              Ref:{" "}
                            </span>
                            {/^https?:\/\//i.test(it.sampleUrl) ? (
                              <a
                                href={it.sampleUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1 break-all"
                              >
                                {it.sampleUrl}
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-slate-700">{it.sampleUrl}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mô tả / Yêu cầu chung */}
            {currentTask.description && (
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1 text-xs">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Nội dung / Yêu cầu chung
                </div>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {currentTask.description}
                </p>
              </div>
            )}

            {/* Tài liệu tham khảo đính kèm */}
            {briefRefAssets.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-1.5 text-xs">
                <div className="text-[11px] font-extrabold text-amber-900">
                  Tài liệu đính kèm ({briefRefAssets.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {briefRefAssets.map((a) => (
                    <a
                      key={a.id}
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-amber-200 px-2.5 py-1 font-semibold text-blue-700 hover:underline"
                    >
                      <Link2 className="w-3 h-3" />
                      {a.label}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CỘT PHẢI: LEADER CHECK & PHÂN CÔNG PIC */}
          <div className="lg:col-span-5 p-4 sm:p-5 space-y-4 bg-white">
            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            {/* Checklist kiểm tra nhanh của Leader */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2 text-xs">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                Checklist Leader Check Đơn
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkedBrief}
                  onChange={(e) => setCheckedBrief(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 cursor-pointer"
                />
                <span>Đã kiểm tra đủ nội dung chữ, kích thước &amp; ref</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkedDeadline}
                  onChange={(e) => setCheckedDeadline(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 cursor-pointer"
                />
                <span>Đã rà soát Deadline phù hợp tải sản xuất của team</span>
              </label>
              <div className="flex items-center gap-2 text-slate-700">
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center text-white text-[10px] ${
                    selectedIds.length > 0 ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                >
                  {selectedIds.length > 0 ? <Check className="w-3 h-3" /> : "!"}
                </span>
                <span
                  className={
                    selectedIds.length > 0
                      ? "font-bold text-emerald-800"
                      : "font-semibold text-orange-700"
                  }
                >
                  {selectedIds.length > 0
                    ? `Đã chọn ${selectedIds.length} thành viên PIC`
                    : "Chọn thành viên PIC bên dưới *"}
                </span>
              </div>
            </div>

            {/* Chọn thành viên PIC trong team */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <Users className="w-4 h-4 text-blue-600" />
                  Chọn PIC trong Team * ({selectedIds.length} đã chọn)
                </label>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {primaryGroup.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
                      Đúng chuyên môn ưu tiên
                    </div>
                    {primaryGroup.map(renderMemberChoice)}
                  </div>
                )}

                {secondaryGroup.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {primaryGroup.length > 0 && (
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Thành viên khác trong team
                      </div>
                    )}
                    {secondaryGroup.map(renderMemberChoice)}
                  </div>
                )}
              </div>
            </div>

            {/* Chốt lại Deadline nếu cần */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1">
                <CalendarClock className="w-3.5 h-3.5 text-slate-500" />
                Deadline giao cho PIC
              </label>
              <input
                type="datetime-local"
                value={dueAtDraft}
                onChange={(e) => setDueAtDraft(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Phản hồi công khai gửi phòng ban đặt đơn */}
            {currentTask.isOutsideDepartment && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <MessageSquareText className="w-3.5 h-3.5 text-blue-600" />
                  Phản hồi gửi phòng ban (hiện trên link tra cứu)
                </label>
                <div className="flex flex-wrap gap-1">
                  {EXTERNAL_PUBLIC_NOTE_PRESETS.slice(0, 3).map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPublicNoteDraft(preset)}
                      className="rounded-md border border-blue-200 bg-blue-50/70 hover:bg-blue-100 px-2 py-0.5 text-[10.5px] font-semibold text-blue-800 cursor-pointer"
                    >
                      Mẫu {idx + 1}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  data-testid="check-modal-public-note"
                  value={publicNoteDraft}
                  onChange={(e) => setPublicNoteDraft(e.target.value)}
                  placeholder="VD: Team MKT đã duyệt đơn và giao bạn thiết kế triển khai..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {/* Nút hành động */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <button
                type="button"
                data-testid="check-modal-approve-assign-btn"
                disabled={saving}
                onClick={() => void handleApproveAndAssign()}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white py-2.5 px-4 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving
                  ? "Đang lưu & gửi thông báo..."
                  : needsApprove
                    ? "Duyệt đơn & Giao PIC ngay"
                    : "Lưu & Giao PIC cho thành viên"}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {currentTask.isOutsideDepartment && (
                  <button
                    type="button"
                    data-testid="check-modal-request-info-btn"
                    disabled={saving}
                    onClick={() => void handleRequestMoreInfo()}
                    className="flex-1 rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 disabled:opacity-60 text-orange-900 py-2 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Yêu cầu bổ sung brief
                  </button>
                )}

                {onOpenFullDrawer && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = currentTask.id;
                      onClose();
                      onOpenFullDrawer(id);
                    }}
                    className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 py-2 px-3 text-xs font-bold cursor-pointer"
                  >
                    Mở chi tiết đầy đủ
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
