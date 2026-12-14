"use client";

import { useRef, useState } from "react";
import {
  Bot,
  Camera,
  Check,
  Clock,
  ExternalLink,
  EyeOff,
  Forward,
  GripVertical,
  PenLine,
  Send,
  Trash2,
} from "lucide-react";
import { CustomizableOptionSelect } from "@/components/customizable-option-select";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { PlatformLogo } from "@/components/platform-logo";
import {
  deriveDefaultFormat,
  getAllowedContentStatusesForRole,
  getContentRouteMeta,
  getContentStatusDisplay,
  getPostFormatMeta,
  normalizeRouteSelectValue,
  type ProjectContentOptionKind,
} from "@/lib/content-plan";
import {
  getVnDateString,
  getVnTimeString,
  replaceVnDatePreservingTime,
} from "@/lib/dates";
import { normalizePlatformSelectValue } from "@/lib/platform-meta";
import { isInlineUploadedMedia } from "@/lib/inline-media";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import type { GeminiQcCheckResponse } from "@/lib/gemini-shared";
import type { ProjectChannelSuggestions, SimpleUser, TaskItem } from "@/types/crm";
import type { TaskStatus, UserRole } from "@/generated/prisma/client";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_RE = /^\d{2}:\d{2}$/;

/**
 * Ô nhập ngày / giờ inline an toàn: giữ nháp cục bộ khi đang gõ, không khóa input giữa chừng
 * và chỉ gửi PATCH khi chọn xong ngày hợp lệ (hoặc xóa hẳn rồi rời ô), tránh lỗi mất ngày/giờ.
 */
function InlineSafeDateInput({
  value,
  ariaLabel,
  disabled,
  className,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  onCommit: (nextDate: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const [lastCommitted, setLastCommitted] = useState(value);
  const [prevProp, setPrevProp] = useState(value);
  if (!focused && prevProp !== value) {
    setPrevProp(value);
    setDraft(value);
    setLastCommitted(value);
  }

  function commitIfChanged(candidate: string) {
    const cleaned = candidate.trim();
    if (cleaned !== "" && !ISO_DATE_RE.test(cleaned)) return;
    if (cleaned === lastCommitted) return;
    setLastCommitted(cleaned);
    onCommit(cleaned);
  }

  return (
    <input
      type="date"
      aria-label={ariaLabel}
      value={focused ? draft : value}
      disabled={disabled && !focused}
      onFocus={() => {
        setFocused(true);
        setDraft(value);
        setLastCommitted(value);
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        // Lưu ngay khi chọn ngày hoàn chỉnh từ lịch popup; bỏ qua chuỗi rỗng tạm khi đang gõ bàn phím
        if (ISO_DATE_RE.test(next)) {
          commitIfChanged(next);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitIfChanged(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(value);
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

function InlineSafeTimeInput({
  value,
  ariaLabel,
  disabled,
  className,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  onCommit: (nextTime: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const [lastCommitted, setLastCommitted] = useState(value);
  const [prevProp, setPrevProp] = useState(value);
  if (!focused && prevProp !== value) {
    setPrevProp(value);
    setDraft(value);
    setLastCommitted(value);
  }

  function commitIfChanged(candidate: string) {
    const cleaned = candidate.trim();
    if (!TIME_24H_RE.test(cleaned)) return;
    if (cleaned === lastCommitted) return;
    setLastCommitted(cleaned);
    onCommit(cleaned);
  }

  return (
    <input
      type="time"
      aria-label={ariaLabel}
      value={focused ? draft : value}
      disabled={disabled && !focused}
      onFocus={() => {
        setFocused(true);
        setDraft(value);
        setLastCommitted(value);
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (TIME_24H_RE.test(next)) {
          commitIfChanged(next);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitIfChanged(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(value);
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

interface ContentCalendarRowProps {
  task: TaskItem;
  projectSlug: string;
  users: SimpleUser[];
  routeOptions: string[];
  platformOptions: string[];
  formatOptions: string[];
  linkedMediaOrders?: TaskItem[];
  channelSuggestions?: ProjectChannelSuggestions | null;
  todayStr: string;
  currentUserRole: UserRole;
  rowBusy: boolean;
  deleteMode: boolean;
  deletable: boolean;
  deleting: boolean;
  isSelectedForDelete: boolean;
  archiveMode?: boolean;
  archiving?: boolean;
  isSelectedForArchive?: boolean;
  savedAiResult: GeminiQcCheckResponse | null;
  manualDragEnabled?: boolean;
  onRequestManualMode?: () => void;
  isDragging?: boolean;
  dropIndicator?: "BEFORE" | "AFTER" | null;
  onRowDragStart?: (taskId: string) => void;
  onRowDragOver?: (taskId: string, position: "BEFORE" | "AFTER") => void;
  onRowDrop?: (
    draggedId: string,
    targetId: string,
    position: "BEFORE" | "AFTER"
  ) => void;
  onRowDragEnd?: () => void;
  onToggleSelectDelete: (taskId: string) => void;
  onRequestDeleteSingle: (taskId: string) => void;
  onToggleSelectArchive?: (taskId: string) => void;
  onRequestArchiveSingle?: (taskId: string) => void;
  onPatchTaskInline: (
    taskId: string,
    payload: Record<string, unknown>,
    toastMsg?: string
  ) => void;
  onAddProjectOption?: (
    kind: ProjectContentOptionKind,
    newValue: string
  ) => Promise<boolean>;
  onOpenEditor: (task: TaskItem) => void;
  onOpenMediaOrder?: (taskId: string) => void;
  onInspectAiScore: (taskId: string) => void;
  onRequestMediaOrder: (task: TaskItem) => void;
  onRequireCaptionBeforeSubmit: (task: TaskItem) => void;
  groupDispatchSummary?: { total: number; published: number } | null;
  onDistributeToGroups?: (task: TaskItem) => void;
  onForwardToGroup?: (task: TaskItem) => void;
}

export function ContentCalendarRow({
  task: t,
  projectSlug,
  users,
  routeOptions,
  platformOptions,
  formatOptions,
  linkedMediaOrders = [],
  todayStr,
  currentUserRole,
  rowBusy,
  deleteMode,
  deletable,
  deleting,
  isSelectedForDelete,
  archiveMode = false,
  archiving = false,
  isSelectedForArchive = false,
  savedAiResult,
  manualDragEnabled = true,
  onRequestManualMode,
  isDragging = false,
  dropIndicator = null,
  onRowDragStart,
  onRowDragOver,
  onRowDrop,
  onRowDragEnd,
  onToggleSelectDelete,
  onRequestDeleteSingle,
  onToggleSelectArchive,
  onRequestArchiveSingle,
  onPatchTaskInline,
  onAddProjectOption,
  onOpenEditor,
  onOpenMediaOrder,
  onInspectAiScore,
  onRequestMediaOrder,
  onRequireCaptionBeforeSubmit,
  groupDispatchSummary = null,
  onDistributeToGroups,
  onForwardToGroup,
}: ContentCalendarRowProps) {
  const rowRef = useRef<HTMLTableRowElement | null>(null);

  const pubDateVal = t.scheduledPublishAt
    ? getVnDateString(new Date(t.scheduledPublishAt))
    : "";
  const pubTimeVal = t.scheduledPublishAt
    ? getVnTimeString(t.scheduledPublishAt, "09:00")
    : "";
  const mediaDueVal = t.mediaDueAt ? getVnDateString(new Date(t.mediaDueAt)) : "";
  const contentDueVal = t.dueAt ? getVnDateString(new Date(t.dueAt)) : "";
  const normalizedRoute = normalizeRouteSelectValue(t.contentAngle, routeOptions);
  const routeMeta = getContentRouteMeta(normalizedRoute);
  const formatVal = deriveDefaultFormat(t);
  const formatMeta = getPostFormatMeta(formatVal);
  const statusMeta = getContentStatusDisplay(t.status, t.isAired);
  const isToday = pubDateVal === todayStr;

  const canSubmitReview =
    t.status !== "WAITING_APPROVAL" &&
    t.status !== "REQUESTER_REVIEW" &&
    t.status !== "APPROVED_FINAL" &&
    t.status !== "PUBLISHED" &&
    t.status !== "DONE";

  const canDragRow = manualDragEnabled && Boolean(onRowDragStart) && !rowBusy;

  function computeDropPosition(e: React.DragEvent<HTMLTableRowElement>): "BEFORE" | "AFTER" {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? "BEFORE" : "AFTER";
  }

  return (
    <tr
      ref={rowRef}
      data-row-task-id={t.id}
      onDragOver={(e) => {
        if (!onRowDragOver) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        onRowDragOver(t.id, computeDropPosition(e));
      }}
      onDrop={(e) => {
        if (!onRowDrop) return;
        e.preventDefault();
        const transferredId = e.dataTransfer.getData("text/plain") || "";
        onRowDrop(transferredId, t.id, computeDropPosition(e));
      }}
      className={`align-top transition-colors ${
        isDragging
          ? "opacity-45 bg-blue-50/50"
          : dropIndicator === "BEFORE"
            ? "shadow-[inset_0_3px_0_0_#2563eb] bg-blue-50/35"
            : dropIndicator === "AFTER"
              ? "shadow-[inset_0_-3px_0_0_#2563eb] bg-blue-50/35"
              : isSelectedForDelete
                ? "bg-rose-50/70"
                : isSelectedForArchive
                  ? "bg-amber-50/80"
                  : isToday
                    ? "bg-amber-50/40 hover:bg-amber-50/70"
                    : "hover:bg-slate-50/80"
      }`}
    >
      {/* Tay nắm kéo thả ở đầu dòng (chế độ Thủ công: bàn tay kéo lên xuống; chế độ Thời gian: bấm để chuyển nhanh sang Thủ công) */}
      <td
        data-drag-handle={t.id}
        draggable={canDragRow}
        onClick={() => {
          if (!manualDragEnabled && onRequestManualMode) {
            onRequestManualMode();
          }
        }}
        onDragStart={(e) => {
          if (!canDragRow) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", t.id);
          if (rowRef.current && typeof e.dataTransfer.setDragImage === "function") {
            e.dataTransfer.setDragImage(rowRef.current, 24, 22);
          }
          onRowDragStart?.(t.id);
        }}
        onDragEnd={() => {
          onRowDragEnd?.();
        }}
        title={
          manualDragEnabled
            ? "Giữ và kéo lên/xuống để sắp xếp thứ tự dòng"
            : "Đang sắp xếp theo thời gian — bấm vào đây để chuyển sang chế độ Thủ công (Kéo thả)"
        }
        className={`w-9 py-2.5 px-1 text-center align-middle select-none transition-colors ${
          canDragRow
            ? "cursor-grab active:cursor-grabbing text-slate-400 hover:text-blue-600 hover:bg-blue-50/70"
            : !manualDragEnabled && onRequestManualMode
              ? "cursor-pointer text-slate-200 hover:text-amber-600 hover:bg-amber-50/60"
              : "text-slate-200 cursor-default"
        }`}
      >
        <span
          aria-label={`Kéo thả sắp xếp dòng ${t.title}`}
          className="inline-flex items-center justify-center w-6 h-8 rounded-md"
        >
          <GripVertical className="w-4 h-4" />
        </span>
      </td>
      {archiveMode && (
        <td className="py-2.5 px-2 whitespace-nowrap text-center bg-amber-50/40">
          <div className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={isSelectedForArchive}
              onChange={() => onToggleSelectArchive?.(t.id)}
              aria-label={`Chọn ẩn ${t.title}`}
              className="rounded border-amber-400 cursor-pointer accent-amber-600"
            />
            <button
              type="button"
              disabled={archiving}
              onClick={() => onRequestArchiveSingle?.(t.id)}
              title={`Ẩn "${t.title}" vào Kho lưu trữ`}
              aria-label={`Ẩn nhanh ${t.title}`}
              className="rounded-lg p-1 text-amber-700 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      )}
      {deleteMode && (
        <td className="py-2.5 px-2 whitespace-nowrap text-center bg-rose-50/40">
          {deletable ? (
            <div className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={isSelectedForDelete}
                onChange={() => onToggleSelectDelete(t.id)}
                aria-label={`Chọn xóa ${t.title}`}
                className="rounded border-rose-300 cursor-pointer"
              />
              <button
                type="button"
                disabled={deleting}
                onClick={() => onRequestDeleteSingle(t.id)}
                title={`Xóa "${t.title}"`}
                className="rounded-lg p-1 text-rose-600 hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <span
              title="Không có quyền xóa"
              className="text-[10px] text-slate-300"
            >
              —
            </span>
          )}
        </td>
      )}

      {/* 1. Ngày đăng + Giờ đăng bên dưới */}
      <td className="py-2.5 px-2 whitespace-nowrap">
        <div className="space-y-1">
          <InlineSafeDateInput
            ariaLabel={`Ngày đăng ${t.code}`}
            value={pubDateVal}
            disabled={rowBusy}
            onCommit={(nextDate) => {
              const keepTime = pubTimeVal || "09:00";
              onPatchTaskInline(
                t.id,
                {
                  scheduledPublishAt: nextDate
                    ? `${nextDate}T${keepTime}:00+07:00`
                    : null,
                },
                "Đã cập nhật ngày đăng."
              );
            }}
            className={`w-full rounded-lg border px-1.5 py-1 text-xs font-semibold ${
              isToday
                ? "border-amber-400 bg-amber-50 text-amber-900"
                : "border-slate-200 bg-white text-slate-800"
            }`}
          />
          <div className="flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
            <InlineSafeTimeInput
              ariaLabel={`Giờ đăng ${t.code}`}
              value={pubTimeVal}
              disabled={rowBusy}
              onCommit={(nextTime) => {
                if (!nextTime) return;
                const targetDate = pubDateVal || todayStr;
                onPatchTaskInline(
                  t.id,
                  {
                    scheduledPublishAt: `${targetDate}T${nextTime}:00+07:00`,
                  },
                  `Đã cập nhật giờ đăng ${nextTime}.`
                );
              }}
              className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700"
            />
          </div>
        </div>
      </td>

      {/* 2. Tuyến nội dung */}
      <td className="py-2.5 px-2 min-w-[125px]">
        <CustomizableOptionSelect
          value={normalizedRoute}
          options={routeOptions}
          emptyLabel="-- Tuyến --"
          placeholder="Tên tuyến mới..."
          disabled={rowBusy}
          selectClassName={`rounded-full border px-2 py-1 text-[11px] font-bold cursor-pointer max-w-[140px] ${routeMeta.badgeClass}`}
          inputClassName="w-28 rounded-lg border-2 border-blue-400 bg-white px-2 py-1 text-[11px] font-bold text-slate-900 focus:outline-none"
          onChange={(val) =>
            onPatchTaskInline(
              t.id,
              { contentAngle: val || null },
              "Đã đổi tuyến nội dung."
            )
          }
          onAddOption={
            onAddProjectOption
              ? (val) => onAddProjectOption("ROUTES", val)
              : undefined
          }
        />
      </td>

      {/* 3. Nội dung / Brief */}
      <td className="py-2.5 px-2 max-w-[200px]">
        <button
          type="button"
          data-testid={`content-row-title-btn-${t.id}`}
          onClick={() => onOpenEditor(t)}
          className="w-full text-left cursor-pointer group"
        >
          <div className="font-bold text-slate-900 group-hover:text-blue-700 line-clamp-3 leading-snug">
            {t.title}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span className="font-mono text-[10px] text-slate-400">{t.code}</span>
            {t.sourceTask && (
              <span
                title={`Chuyển tiếp từ ${t.sourceTask.project?.name || "dự án gốc"} (${t.sourceTask.code}): ${t.sourceTask.title}`}
                className="rounded bg-teal-50 border border-teal-200 text-teal-800 px-1.5 py-0.5 text-[10px] font-bold truncate max-w-[165px]"
              >
                ↪ {t.sourceTask.project?.name || t.sourceTask.code}
              </span>
            )}
            {t.contentPillar && (
              <span className="rounded bg-emerald-50 border border-emerald-200 text-emerald-800 px-1.5 py-0.5 text-[10px] truncate max-w-[130px]">
                {t.contentPillar}
              </span>
            )}
          </div>
        </button>
      </td>

      {/* 4. Nền tảng */}
      <td className="py-2.5 px-2 min-w-[130px]">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <PlatformLogo platform={t.platform} size="xs" />
            <CustomizableOptionSelect
              value={normalizePlatformSelectValue(t.platform)}
              options={platformOptions}
              placeholder="Nền tảng mới..."
              disabled={rowBusy}
              selectClassName="rounded-lg border border-blue-200 bg-blue-50/70 text-blue-800 px-1.5 py-1 text-[11px] font-bold max-w-[115px]"
              inputClassName="w-24 rounded-lg border-2 border-blue-400 bg-white px-2 py-1 text-[11px] font-bold text-slate-900 focus:outline-none"
              onChange={(val) => onPatchTaskInline(t.id, { platform: val })}
              onAddOption={
                onAddProjectOption
                  ? (val) => onAddProjectOption("PLATFORMS", val)
                  : undefined
              }
            />
          </div>
          {t.publishChannel && (
            <div
              title={t.publishChannel}
              className="text-[11px] font-medium text-slate-500 truncate max-w-[140px]"
            >
              {t.publishChannel}
            </div>
          )}
        </div>
      </td>

      {/* 5. Bài viết + huy hiệu điểm Gemini AI đã lưu */}
      <td
        onClick={() => onOpenEditor(t)}
        className="py-2.5 px-2 cursor-pointer max-w-[260px]"
      >
        {t.caption && t.caption.trim() ? (
          <div className="rounded-xl border border-slate-200 hover:border-blue-400 bg-slate-50/70 hover:bg-blue-50/30 p-2 space-y-1 transition">
            <button
              type="button"
              data-testid={`content-row-caption-btn-${t.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenEditor(t);
              }}
              className="w-full text-left cursor-pointer"
            >
              <p className="text-slate-800 line-clamp-3 whitespace-pre-line leading-snug">
                {t.caption}
              </p>
            </button>
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenEditor(t);
                }}
                className="font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <PenLine className="w-3 h-3" />
                Sửa ({t.caption.length})
              </button>
              {savedAiResult && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectAiScore(t.id);
                  }}
                  title="Xem chi tiết kết quả Gemini AI Check đã lưu"
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-extrabold cursor-pointer ${
                    savedAiResult.result.score >= 80
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : savedAiResult.result.score >= 60
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  <Bot className="w-3 h-3" />
                  {savedAiResult.result.score}đ
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-testid={`content-row-caption-btn-${t.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenEditor(t);
              }}
              className="rounded-xl border border-dashed border-blue-300 hover:border-blue-500 hover:bg-blue-50/60 px-2.5 py-2 text-[11px] font-bold text-blue-700 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <PenLine className="w-3.5 h-3.5" />
              Viết bài
            </button>
            {savedAiResult && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onInspectAiScore(t.id);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 cursor-pointer"
              >
                <Bot className="w-3 h-3" />
                {savedAiResult.result.score}đ
              </button>
            )}
          </div>
        )}
      </td>

      {/* 6. Format */}
      <td className="py-2.5 px-2 min-w-[105px]">
        <CustomizableOptionSelect
          value={formatVal}
          options={formatOptions}
          placeholder="Format mới..."
          disabled={rowBusy}
          selectClassName={`rounded-full border px-2 py-1 text-[11px] font-bold cursor-pointer max-w-[120px] ${formatMeta.badgeClass}`}
          inputClassName="w-24 rounded-lg border-2 border-blue-400 bg-white px-2 py-1 text-[11px] font-bold text-slate-900 focus:outline-none"
          onChange={(val) => onPatchTaskInline(t.id, { postFormat: val })}
          onAddOption={
            onAddProjectOption
              ? (val) => onAddProjectOption("FORMATS", val)
              : undefined
          }
        />
      </td>

      {/* 7. Tình trạng (Sau Format, trước Deadline — Leader đổi trực tiếp mọi trạng thái, đồng bộ TikTok) */}
      <td className="py-2.5 px-2 whitespace-nowrap">
        <select
          data-testid={`content-row-status-${t.id}`}
          aria-label={`Tình trạng ${t.code}`}
          value={t.status}
          disabled={rowBusy}
          onChange={(e) => {
            const nextStatus = e.target.value as TaskStatus;
            if (nextStatus === t.status) return;
            if (nextStatus === "WAITING_APPROVAL") {
              if (!t.caption?.trim()) {
                onRequireCaptionBeforeSubmit(t);
                return;
              }
              onPatchTaskInline(
                t.id,
                {
                  action: "SUBMIT_FOR_REVIEW",
                  notifyUrl: `/projects/${projectSlug}?tab=CONTENT_CALENDAR&taskId=${t.id}`,
                },
                `Đã gửi bài ${t.code} & thông báo cho Leader duyệt!`
              );
              return;
            }
            if (nextStatus === "APPROVED_FINAL" && currentUserRole === "LEADER") {
              onPatchTaskInline(
                t.id,
                { action: "APPROVE" },
                `Đã duyệt Final bài ${t.code}!`
              );
              return;
            }
            if (nextStatus === "PUBLISHED") {
              onPatchTaskInline(
                t.id,
                { action: "MARK_PUBLISHED", isAired: true },
                `Đã đánh dấu Đã Air / Đăng bài ${t.code}!`
              );
              return;
            }
            if (nextStatus === "DONE") {
              onPatchTaskInline(
                t.id,
                { action: "MARK_DONE" },
                `Đã hoàn tất bài ${t.code}!`
              );
              return;
            }
            onPatchTaskInline(
              t.id,
              { status: nextStatus, isAired: false },
              "Đã cập nhật tình trạng bài viết."
            );
          }}
          className={`rounded-full border px-2 py-1 text-[11px] font-bold cursor-pointer max-w-[140px] ${statusMeta.badgeClass}`}
        >
          {getAllowedContentStatusesForRole(currentUserRole, t.status).map(
            (opt) => (
              <option
                key={opt.value}
                value={opt.value}
                disabled={opt.disabled}
              >
                {opt.label}
              </option>
            )
          )}
        </select>
      </td>

      {/* 8. Deadline gộp (Dòng trên: Content, Dòng dưới: Ấn phẩm) */}
      <td className="py-2.5 px-2 whitespace-nowrap">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="w-14 shrink-0 text-[10px] font-bold text-emerald-700">
              Content
            </span>
            <InlineSafeDateInput
              ariaLabel={`Deadline Content ${t.code}`}
              value={contentDueVal}
              disabled={rowBusy}
              onCommit={(nextDate) =>
                onPatchTaskInline(t.id, {
                  dueAt: replaceVnDatePreservingTime(
                    nextDate,
                    t.dueAt,
                    "17:00"
                  ),
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-14 shrink-0 text-[10px] font-bold text-amber-700">
              Ấn phẩm
            </span>
            <InlineSafeDateInput
              ariaLabel={`Deadline Ấn phẩm ${t.code}`}
              value={mediaDueVal}
              disabled={rowBusy}
              onCommit={(nextDate) =>
                onPatchTaskInline(t.id, {
                  mediaDueAt: replaceVnDatePreservingTime(
                    nextDate,
                    t.mediaDueAt,
                    "17:00"
                  ),
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
            />
          </div>
        </div>
      </td>

      {/* 9. Link SP & Trạng thái Media liên kết 2 chiều */}
      <td className="py-2.5 px-2 max-w-[140px] space-y-1">
        {linkedMediaOrders.length > 0 && (
          <div className="space-y-1">
            {linkedMediaOrders.map((m) => {
              const isDone =
                m.status === "APPROVED_FINAL" ||
                m.status === "PUBLISHED" ||
                m.status === "DONE";
              const isRequesterCheck = m.status === "REQUESTER_REVIEW";
              const isWaiting = m.status === "WAITING_APPROVAL";
              const isRev = m.status === "REVISION_NEEDED";
              const finalAsset =
                m.assets.find((a) => a.kind === "FINAL") || m.assets[0];
              return (
                <div key={m.id} className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onOpenMediaOrder?.(m.id)}
                    title={`${m.code}: ${m.title}`}
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap cursor-pointer ${
                      isDone
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : isRequesterCheck
                          ? "bg-cyan-50 text-cyan-900 border-cyan-300 ring-1 ring-cyan-200"
                          : isWaiting
                            ? "bg-sky-50 text-sky-800 border-sky-200"
                            : isRev
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-amber-50 text-amber-900 border-amber-200"
                    }`}
                  >
                    {isDone
                      ? "✅ Media Final"
                      : isRequesterCheck
                        ? "👁️ Media nộp • Chờ check"
                        : isWaiting
                          ? "👀 Media chờ Leader"
                          : isRev
                            ? "🔧 Media sửa"
                            : "🎨 Media đang làm"}
                  </button>
                  {finalAsset &&
                    (isInlineUploadedMedia(finalAsset.url) ? (
                      <button
                        type="button"
                        onClick={() => onOpenMediaOrder?.(m.id)}
                        title="Xem ảnh thành phẩm Media"
                        className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <a
                        href={finalAsset.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Mở link sản phẩm Media"
                        className="text-emerald-700 hover:text-emerald-900"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                </div>
              );
            })}
          </div>
        )}

        {t.productLink ? (
          <a
            href={t.productLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline whitespace-nowrap"
          >
            Mở link
            <ExternalLink className="w-3 h-3" />
          </a>
        ) : t.assets[0] ? (
          isInlineUploadedMedia(t.assets[0].url) ? (
            <button
              type="button"
              onClick={() => onOpenEditor(t)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap cursor-pointer"
            >
              Xem ảnh ({t.assets.length})
            </button>
          ) : (
            <a
              href={t.assets[0].url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap"
            >
              Ảnh/File
              <ExternalLink className="w-3 h-3" />
            </a>
          )
        ) : linkedMediaOrders.length === 0 ? (
          <button
            type="button"
            onClick={() => onOpenEditor(t)}
            className="text-[11px] text-slate-400 hover:text-blue-600 cursor-pointer whitespace-nowrap"
          >
            + Gắn link
          </button>
        ) : null}
      </td>

      {/* 10. PIC (hỗ trợ chọn 1 hoặc nhiều người) */}
      <td className="py-2.5 px-2 min-w-[125px]">
        <MultiAssigneePicker
          users={users}
          value={getTaskAssigneeIds(t)}
          disabled={rowBusy}
          compact
          popoverAlign="right"
          placeholder="Chưa gán"
          onChange={(nextIds) =>
            onPatchTaskInline(
              t.id,
              {
                assigneeIds: nextIds,
                assigneeId: nextIds[0] || null,
              },
              nextIds.length > 1
                ? `Đã gán ${nextIds.length} người thực hiện.`
                : "Đã cập nhật PIC."
            )
          }
        />
      </td>

      {/* 11. Thao tác (Đã bỏ AI Check theo tối ưu) */}
      <td className="py-2.5 px-2 whitespace-nowrap text-right">
        <div className="inline-flex items-center gap-1">
          {canSubmitReview && (
            <button
              type="button"
              disabled={rowBusy}
              onClick={() => {
                if (!t.caption?.trim()) {
                  onRequireCaptionBeforeSubmit(t);
                  return;
                }
                onPatchTaskInline(
                  t.id,
                  {
                    action: "SUBMIT_FOR_REVIEW",
                    notifyUrl: `/projects/${projectSlug}?tab=CONTENT_CALENDAR&taskId=${t.id}`,
                  },
                  `Đã gửi bài ${t.code} & thông báo cho Leader duyệt!`
                );
              }}
              title="Gửi Leader duyệt & bắn thông báo"
              className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              Gửi duyệt
            </button>
          )}

          {currentUserRole === "LEADER" && t.status === "WAITING_APPROVAL" && (
            <button
              type="button"
              disabled={rowBusy}
              onClick={() =>
                onPatchTaskInline(
                  t.id,
                  { action: "APPROVE" },
                  `Đã duyệt Final bài ${t.code}!`
                )
              }
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3 h-3" />
              Duyệt
            </button>
          )}

          {onDistributeToGroups && (
            <button
              type="button"
              data-testid={`content-row-distribute-groups-${t.id}`}
              onClick={() => onDistributeToGroups(t)}
              title="Phân phối bài viết này lên các Group FB / Zalo"
              className="rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              {groupDispatchSummary && groupDispatchSummary.total > 0
                ? `Group (${groupDispatchSummary.published}/${groupDispatchSummary.total})`
                : "Rải Group"}
            </button>
          )}

          {onForwardToGroup && (
            <button
              type="button"
              data-testid={`content-row-forward-group-${t.id}`}
              onClick={() => onForwardToGroup(t)}
              title="Chuyển tiếp bài này sang Group & Seeding của dự án này hoặc dự án khác"
              className="rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Forward className="w-3 h-3" />
              Sang Group
            </button>
          )}

          <button
            type="button"
            onClick={() => onRequestMediaOrder(t)}
            title="Đặt Order Ảnh/Video cho Media từ bài viết này"
            className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Camera className="w-3 h-3" />
            Order Media
          </button>

          {deletable && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => onRequestDeleteSingle(t.id)}
              title={`Xóa "${t.title}"`}
              className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 p-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
