"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Link2,
  Phone,
  Send,
  Trash2,
  User,
} from "lucide-react";
import {
  TASK_STATUS_META,
  isNoProjectSlug,
  isTaskOverdue,
} from "@/lib/constants";
import { formatVnDateTime, parseVnDateTimeLocalToIso } from "@/lib/dates";
import { buildPublicOrderTrackPath } from "@/lib/external-order";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { TaskAssigneesBadges } from "@/components/task-assignees-badges";
import { useToast } from "@/components/toast-provider";
import {
  VIDEO_ORDER_KIND_META,
  countFilledScriptRows,
  getItemVideoOrderKind,
  normalizeMediaBriefItems,
} from "@/lib/media-brief";
import { canUserDeleteTask } from "@/lib/task-delete";
import { isInlineUploadedMedia } from "@/lib/inline-media";
import { splitMediaOrderAssets } from "@/lib/output-helpers";
import {
  getTaskAssigneeIds,
} from "@/lib/task-assignees";
import { canUserReviewRound1 } from "@/lib/workflow";
import type { SimpleUser, TaskItem } from "@/types/crm";
import type { TaskStatus, UserRole } from "@/generated/prisma/client";

export function toVnDateTimeInputValue(input?: string | Date | null): string {
  if (!input) return "";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return fmt.format(d).replace(" ", "T");
}

export function formatVnShortDate(input: string | Date): string {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

interface MediaBriefRowProps {
  task: TaskItem;
  users: SimpleUser[];
  index: number;
  isImageTab: boolean;
  isOutsideTab?: boolean;
  qtyColumnLabel: string;
  unitLabel: string;
  showProjectColumn: boolean;
  deleteMode: boolean;
  isSelectedForDelete: boolean;
  busy: boolean;
  deleting: boolean;
  currentUserId: string;
  currentUserRole: UserRole;
  allStatuses: TaskStatus[];
  memberEditableStatuses: Set<TaskStatus>;
  onSelectTask: (taskId: string) => void;
  onOpenCheckModal?: (taskId: string) => void;
  onPatchTask: (
    taskId: string,
    payload: Record<string, unknown>,
    successMsg?: string
  ) => Promise<void>;
  onToggleSelectDelete: (taskId: string) => void;
  onRequestDeleteSingle: (taskId: string) => void;
}

export function MediaBriefRow({
  task: t,
  users,
  index,
  isImageTab,
  isOutsideTab = false,
  qtyColumnLabel,
  unitLabel,
  showProjectColumn,
  deleteMode,
  isSelectedForDelete,
  busy,
  deleting,
  currentUserId,
  currentUserRole,
  allStatuses,
  memberEditableStatuses,
  onSelectTask,
  onOpenCheckModal,
  onPatchTask,
  onToggleSelectDelete,
  onRequestDeleteSingle,
}: MediaBriefRowProps) {
  const { showToast } = useToast();
  const stMeta = TASK_STATUS_META[t.status] ?? TASK_STATUS_META.DRAFT;
  const overdue = isTaskOverdue(t);
  const deletable = canUserDeleteTask(t, currentUserId, currentUserRole);
  const assigneeIds = getTaskAssigneeIds(t);
  const needsLeaderCheck =
    currentUserRole === "LEADER" &&
    (t.status === "BRIEF_REVIEW" ||
      (t.isOutsideDepartment && assigneeIds.length === 0));
  const mediaSplit = splitMediaOrderAssets(t);
  const briefAsset = mediaSplit.orderReferenceAssets[0];
  const outputAsset =
    mediaSplit.mediaDeliverableAssets.find((a) => a.kind === "FINAL") ||
    mediaSplit.mediaDeliverableAssets.find((a) => a.kind === "DEMO") ||
    mediaSplit.mediaDeliverableAssets[0];
  const briefItems = normalizeMediaBriefItems(t.mediaBriefItemsJson);
  const isVideoRow = t.taskType === "MEDIA_VIDEO";
  const rowUnitLabel = isOutsideTab
    ? isVideoRow
      ? "video"
      : t.taskType === "MEDIA_IMAGE"
        ? "ảnh"
        : "sp"
    : unitLabel;

  return (
    <tr
      className={`hover:bg-slate-50/80 transition ${
        isSelectedForDelete
          ? "bg-rose-50/70"
          : overdue
            ? "bg-rose-50/35"
            : ""
      }`}
    >
      {deleteMode && (
        <td className="py-3 px-2.5 text-center whitespace-nowrap bg-rose-50/40">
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
            <span className="text-[10px] text-slate-300">—</span>
          )}
        </td>
      )}

      {/* 1. STT */}
      <td className="py-3 px-3 text-center font-bold text-slate-500">
        {index + 1}
      </td>

      {/* (Optional) Dự án */}
      {showProjectColumn && (
        <td className="py-3 px-3 whitespace-nowrap">
          {isNoProjectSlug(t.project.slug) ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: t.project.color }}
              />
              {t.project.name}
            </span>
          ) : (
            <Link
              href={`/projects/${t.project.slug}?tab=MEDIA_BRIEF`}
              className="inline-flex items-center gap-1.5 font-bold text-slate-800 hover:text-blue-700"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: t.project.color }}
              />
              {t.project.name}
            </Link>
          )}
        </td>
      )}

      {/* 2. Ngày order */}
      <td
        className="py-3 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap"
        title={formatVnDateTime(t.createdAt)}
      >
        {formatVnShortDate(t.createdAt)}
      </td>

      {/* 3. Tình trạng */}
      <td className="py-3 px-3 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <select
            value={t.status}
            disabled={busy}
            onChange={(e) => {
              const nextStatus = e.target.value as TaskStatus;
              let payload: Record<string, unknown> = { status: nextStatus };
              if (nextStatus === "REQUESTER_REVIEW") {
                payload = { action: "SUBMIT_FOR_REVIEW" };
              } else if (nextStatus === "WAITING_APPROVAL") {
                payload =
                  t.status === "REQUESTER_REVIEW" &&
                  canUserReviewRound1(t, {
                    id: currentUserId,
                    role: currentUserRole,
                  })
                    ? { action: "REQUESTER_ESCALATE_TO_LEADER" }
                    : { action: "SUBMIT_FOR_REVIEW" };
              } else if (nextStatus === "APPROVED_FINAL") {
                payload =
                  currentUserRole === "LEADER"
                    ? { action: "APPROVE" }
                    : { action: "REQUESTER_APPROVE_FINAL" };
              } else if (nextStatus === "REVISION_NEEDED") {
                payload = { action: "REQUEST_REVISION" };
              } else if (nextStatus === "PUBLISHED") {
                payload = { action: "MARK_PUBLISHED" };
              } else if (nextStatus === "DONE") {
                payload = { action: "MARK_DONE" };
              } else if (
                nextStatus === "IN_PROGRESS" &&
                t.status === "BRIEF_REVIEW" &&
                currentUserRole === "LEADER"
              ) {
                payload = { action: "APPROVE_BRIEF" };
              }
              onPatchTask(
                t.id,
                payload,
                `Đã cập nhật tình trạng ${t.code}.`
              );
            }}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${stMeta.colorClass}`}
          >
            {allStatuses.map((st) => {
              const memberCanFinalizeApproved =
                t.status === "APPROVED_FINAL" &&
                (st === "PUBLISHED" || st === "DONE");
              const memberCanRound1Act =
                t.status === "REQUESTER_REVIEW" &&
                canUserReviewRound1(t, {
                  id: currentUserId,
                  role: currentUserRole,
                }) &&
                (st === "WAITING_APPROVAL" ||
                  st === "APPROVED_FINAL" ||
                  st === "REVISION_NEEDED");
              const disabledOpt =
                currentUserRole !== "LEADER" &&
                !memberEditableStatuses.has(st) &&
                !memberCanFinalizeApproved &&
                !memberCanRound1Act &&
                st !== t.status;
              return (
                <option key={st} value={st} disabled={disabledOpt}>
                  {TASK_STATUS_META[st].shortLabel}
                </option>
              );
            })}
          </select>
          {currentUserRole === "LEADER" && t.status === "BRIEF_REVIEW" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (onOpenCheckModal && (t.isOutsideDepartment || assigneeIds.length === 0)) {
                  onOpenCheckModal(t.id);
                } else {
                  onPatchTask(
                    t.id,
                    { action: "APPROVE_BRIEF" },
                    `Đã duyệt Brief ${t.code}.`
                  );
                }
              }}
              title={
                t.isOutsideDepartment || assigneeIds.length === 0
                  ? "Check đơn & Giao PIC"
                  : "Duyệt Brief ngay"
              }
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white p-1 cursor-pointer"
            >
              <Check className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>

      {/* 4. Deadline */}
      <td className="py-3 px-3 whitespace-nowrap">
        <div className="space-y-1">
          <input
            key={`${t.id}-due-${t.dueAt || ""}`}
            type="datetime-local"
            defaultValue={toVnDateTimeInputValue(t.dueAt)}
            disabled={busy}
            onBlur={(e) => {
              const nextVal = e.target.value;
              const prevVal = toVnDateTimeInputValue(t.dueAt);
              if (nextVal !== prevVal) {
                onPatchTask(
                  t.id,
                  {
                    dueAt: parseVnDateTimeLocalToIso(nextVal),
                  },
                  `Đã cập nhật Deadline ${t.code}.`
                );
              }
            }}
            className={`rounded-lg border px-2 py-1 text-xs font-semibold bg-white ${
              overdue
                ? "border-rose-300 text-rose-700"
                : "border-slate-200 text-slate-700"
            }`}
          />
          {(overdue || t.isRushOrder) && (
            <div className="flex items-center gap-1 text-[10px] font-bold">
              {overdue && (
                <span className="inline-flex items-center gap-0.5 text-rose-600">
                  <AlertTriangle className="w-3 h-3" />
                  Trễ hạn
                </span>
              )}
              {t.isRushOrder && (
                <span className="rounded bg-rose-100 text-rose-700 px-1.5 py-0.5">
                  {t.isOutsideDepartment ? "⚡ Gấp (<7 ngày)" : "Gấp"}
                </span>
              )}
            </div>
          )}
        </div>
      </td>

      {/* 5. Số lượng ảnh / Số lượng video */}
      <td className="py-3 px-3 text-center whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <input
            key={`${t.id}-qty-${t.quantity}`}
            type="number"
            min={1}
            max={99}
            defaultValue={t.quantity || 1}
            disabled={busy}
            onBlur={(e) => {
              const nextQty = Math.max(1, Number(e.target.value || 1));
              if (nextQty !== (t.quantity || 1)) {
                onPatchTask(
                  t.id,
                  { quantity: nextQty },
                  `Đã cập nhật ${qtyColumnLabel.toLowerCase()} ${t.code}.`
                );
              }
            }}
            className={`w-14 rounded-lg border px-1.5 py-1 text-xs text-center font-extrabold bg-white ${
              isOutsideTab
                ? "border-amber-200 text-amber-800"
                : isImageTab
                  ? "border-blue-200 text-blue-700"
                  : "border-violet-200 text-violet-700"
            }`}
          />
          <span className="text-[11px] font-semibold text-slate-500">
            {rowUnitLabel}
          </span>
        </div>
      </td>

      {/* 6. Tiêu đề (+ PIC, Fanpage & Chi tiết từng ảnh/video) */}
      <td className="py-3 px-3 max-w-md">
        <button
          type="button"
          onClick={() => onSelectTask(t.id)}
          className="text-left font-bold text-slate-900 hover:text-blue-700 line-clamp-2 cursor-pointer"
        >
          {t.title}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <span className="font-mono font-semibold text-slate-400">{t.code}</span>
          {t.isOutsideDepartment && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 font-extrabold text-amber-900">
              <Building2 className="w-3 h-3 shrink-0" />
              {t.externalDepartment || "Ngoài team"}
            </span>
          )}
          {t.isOutsideDepartment && t.externalSenderName && (
            <span className="inline-flex items-center gap-1 rounded bg-orange-50 border border-orange-200 px-1.5 py-0.5 font-semibold text-orange-900">
              <User className="w-3 h-3 shrink-0" />
              {t.externalSenderName}
            </span>
          )}
          {t.isOutsideDepartment && t.externalContact && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-medium text-slate-700">
              <Phone className="w-2.5 h-2.5 shrink-0" />
              {t.externalContact}
            </span>
          )}
          {t.publishChannel && (
            <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 font-semibold text-blue-800">
              {t.publishChannel}
            </span>
          )}
          {briefItems.map((it, itemIdx) => {
            const vidKind = isVideoRow ? getItemVideoOrderKind(it) : null;
            const filledRows = isVideoRow ? countFilledScriptRows(it) : 0;
            return (
              <span
                key={it.id}
                className={`rounded border px-1.5 py-0.5 font-medium ${
                  vidKind
                    ? VIDEO_ORDER_KIND_META[vidKind].badgeClass
                    : "bg-slate-100 border-slate-200 text-slate-700"
                }`}
              >
                {isVideoRow ? `Video ${itemIdx + 1}` : `Ảnh ${itemIdx + 1}`}
                {vidKind
                  ? ` • ${VIDEO_ORDER_KIND_META[vidKind].badgeEmoji} ${VIDEO_ORDER_KIND_META[vidKind].shortLabel}${
                      filledRows > 0
                        ? ` (${filledRows} ${
                            vidKind === "SHOOT_AND_EDIT" ? "cảnh" : "scene"
                          })`
                        : ""
                    }`
                  : `: ${it.ratio}`}
              </span>
            );
          })}
          {briefAsset &&
            (isInlineUploadedMedia(briefAsset.url) ? (
              <button
                type="button"
                onClick={() => onSelectTask(t.id)}
                className="inline-flex items-center gap-0.5 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 font-semibold text-amber-800 hover:underline cursor-pointer"
              >
                <Link2 className="w-3 h-3" />
                Ảnh Brief
              </button>
            ) : (
              <a
                href={briefAsset.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 font-semibold text-amber-800 hover:underline"
              >
                <Link2 className="w-3 h-3" />
                Brief
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            ))}
          {outputAsset &&
            (isInlineUploadedMedia(outputAsset.url) ? (
              <button
                type="button"
                onClick={() => onSelectTask(t.id)}
                className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                <Send className="w-3 h-3" />
                {outputAsset.kind === "FINAL" ? "Ảnh Final" : "Ảnh Demo"}
              </button>
            ) : (
              <a
                href={outputAsset.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-semibold text-emerald-800 hover:underline"
              >
                <Send className="w-3 h-3" />
                {outputAsset.kind === "FINAL" ? "Final" : "Demo"}
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            ))}
        </div>
      </td>

      {/* 7. PIC (Người phụ trách trong team) */}
      <td className="py-3 px-3 min-w-[165px]">
        {currentUserRole === "LEADER" ? (
          <MultiAssigneePicker
            users={users}
            value={assigneeIds}
            disabled={busy}
            compact
            highlightEmpty
            usePortal
            popoverAlign="right"
            placeholder="+ Chọn PIC"
            testId={`row-pic-picker-${t.code}`}
            prioritizeScopes={
              isVideoRow
                ? ["MEDIA_VIDEO", "CONTENT_EDIT", "MEDIA_DESIGN", "CONTENT_DESIGN"]
                : ["MEDIA_DESIGN", "CONTENT_DESIGN", "MEDIA_VIDEO", "CONTENT_EDIT"]
            }
            prioritizeGroupLabel={
              isVideoRow ? "🎬 Team Video" : "🎨 Team Thiết kế / Media"
            }
            onChange={(nextIds) => {
              const names = users
                .filter((u) => nextIds.includes(u.id))
                .map((u) => u.name)
                .join(", ");
              void onPatchTask(
                t.id,
                {
                  assigneeIds: nextIds,
                  assigneeId: nextIds[0] || null,
                },
                nextIds.length > 0
                  ? `Đã giao PIC ${names} cho đơn ${t.code}!`
                  : `Đã bỏ phân công PIC của đơn ${t.code}.`
              );
            }}
          />
        ) : (
          <TaskAssigneesBadges
            task={t}
            size="sm"
            emptyLabel="Chưa giao PIC"
          />
        )}
      </td>

      {/* 8. Chi tiết & Leader Check */}
      <td className="py-3 px-3 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1.5">
          {currentUserRole === "LEADER" &&
            onOpenCheckModal &&
            (needsLeaderCheck || t.isOutsideDepartment) && (
              <button
                type="button"
                data-testid={`row-check-order-${t.code}`}
                onClick={() => onOpenCheckModal(t.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs ${
                  needsLeaderCheck
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                {needsLeaderCheck ? "Check & Giao PIC" : "Check đơn"}
              </button>
            )}
          {t.isOutsideDepartment && (
            <button
              type="button"
              onClick={() => {
                const path = buildPublicOrderTrackPath(t.code);
                const fullUrl =
                  typeof window !== "undefined"
                    ? `${window.location.origin}${path}`
                    : path;
                navigator.clipboard?.writeText(fullUrl);
                showToast(`Đã copy link tra cứu đơn ${t.code}!`);
              }}
              title="Copy link tra cứu tiến độ gửi phòng ban đặt đơn"
              className="rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 px-2 py-1 text-[11px] font-bold text-orange-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              Link tra cứu
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectTask(t.id)}
            className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Mở Brief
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
