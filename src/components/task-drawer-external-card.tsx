"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageSquareText,
  Phone,
  Send,
  ShieldCheck,
  User,
  Users,
} from "lucide-react";
import {
  EXTERNAL_PUBLIC_NOTE_PRESETS,
  buildPublicOrderTrackPath,
} from "@/lib/external-order";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { useToast } from "@/components/toast-provider";
import type { SimpleUser, TaskItem } from "@/types/crm";
import type { UserRole } from "@/generated/prisma/client";

interface TaskDrawerExternalCardProps {
  task: TaskItem;
  users: SimpleUser[];
  currentUserRole: UserRole;
  saving: boolean;
  onPatch: (
    payload: Record<string, unknown>,
    successToast: string
  ) => Promise<boolean | void>;
}

export function TaskDrawerExternalCard({
  task,
  users,
  currentUserRole,
  saving,
  onPatch,
}: TaskDrawerExternalCardProps) {
  const { showToast } = useToast();
  const savedAssigneeIds = getTaskAssigneeIds(task);
  const [prevTaskKey, setPrevTaskKey] = useState(
    `${task.id}:${task.externalPublicNote || ""}:${savedAssigneeIds.join(",")}`
  );
  const [publicNoteDraft, setPublicNoteDraft] = useState(
    task.externalPublicNote || ""
  );
  const [triageAssigneeIds, setTriageAssigneeIds] =
    useState<string[]>(savedAssigneeIds);
  const [editingNote, setEditingNote] = useState(false);

  const nextTaskKey = `${task.id}:${task.externalPublicNote || ""}:${savedAssigneeIds.join(",")}`;
  if (prevTaskKey !== nextTaskKey) {
    setPrevTaskKey(nextTaskKey);
    setPublicNoteDraft(task.externalPublicNote || "");
    setTriageAssigneeIds(savedAssigneeIds);
  }

  const trackPath = buildPublicOrderTrackPath(task.code);
  const isLeader = currentUserRole === "LEADER";
  const needsTriage = isLeader && task.status === "BRIEF_REVIEW";
  const picChanged =
    triageAssigneeIds.length !== savedAssigneeIds.length ||
    triageAssigneeIds.some((id) => !savedAssigneeIds.includes(id));

  function copyTrackUrl() {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${trackPath}`
        : trackPath;
    navigator.clipboard?.writeText(fullUrl);
    showToast(`Đã copy link tra cứu đơn ${task.code} gửi phòng ban đặt đơn!`);
  }

  return (
    <div
      data-testid="task-drawer-external-card"
      className="rounded-2xl border-2 border-orange-200 bg-orange-50/70 p-3.5 sm:p-4 space-y-3 text-xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 font-extrabold text-orange-950">
            <Building2 className="w-4 h-4 text-orange-600" />
            Thông tin Đơn từ Phòng ban khác
          </span>
          {task.isRushOrder ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10.5px] font-extrabold text-rose-700">
              <AlertTriangle className="w-3 h-3" />
              Gấp (&lt; 7 ngày)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
              <ShieldCheck className="w-3 h-3" />
              Đạt chuẩn D-7
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="drawer-copy-track-link"
            onClick={copyTrackUrl}
            className="rounded-lg border border-orange-300 bg-white hover:bg-orange-100 text-orange-900 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            Copy link tra cứu
          </button>
          <a
            href={trackPath}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-orange-200 bg-orange-100/70 hover:bg-orange-200/70 text-orange-950 px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1"
          >
            Xem
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Sender info grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-white border border-orange-200/80 px-3 py-2">
          <div className="text-[10.5px] font-semibold text-slate-400 flex items-center gap-1">
            <User className="w-3 h-3 text-orange-500" />
            Người yêu cầu
          </div>
          <div className="font-bold text-slate-900 mt-0.5 truncate">
            {task.externalSenderName || "Chưa ghi tên"}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-orange-200/80 px-3 py-2">
          <div className="text-[10.5px] font-semibold text-slate-400 flex items-center gap-1">
            <Building2 className="w-3 h-3 text-orange-500" />
            Phòng ban / Bộ phận
          </div>
          <div className="font-bold text-slate-900 mt-0.5 truncate">
            {task.externalDepartment || "Phòng ban ngoài"}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-orange-200/80 px-3 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold text-slate-400 flex items-center gap-1">
              <Phone className="w-3 h-3 text-orange-500" />
              SĐT / Zalo / Email
            </div>
            <div className="font-bold text-slate-900 mt-0.5 truncate">
              {task.externalContact || "Chưa cập nhật"}
            </div>
          </div>
          {task.externalContact && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(task.externalContact || "");
                showToast("Đã copy thông tin liên hệ!");
              }}
              title="Copy liên hệ"
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 shrink-0 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Khu vực Leader Phân công / Đổi PIC luôn hiển thị cho Leader */}
      {isLeader && (
        <div
          data-testid="drawer-external-triage-box"
          className={`rounded-xl border bg-white p-3 space-y-2.5 ${
            needsTriage || savedAssigneeIds.length === 0
              ? "border-emerald-300 ring-1 ring-emerald-100"
              : "border-slate-200"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              {needsTriage
                ? "⚡ Leader check đơn & Phân công PIC"
                : "👤 Phân công / Đổi PIC trong Team"}
            </div>
            {savedAssigneeIds.length === 0 && (
              <span className="rounded-full bg-orange-100 border border-orange-200 text-orange-800 px-2 py-0.5 text-[10px] font-extrabold">
                Chưa giao PIC
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <div className="flex-1 min-w-0">
              <MultiAssigneePicker
                users={users}
                value={triageAssigneeIds}
                onChange={setTriageAssigneeIds}
                placeholder="-- Chọn thành viên trong team làm PIC --"
                highlightEmpty
                usePortal
                testId="drawer-external-pic-picker"
              />
            </div>

            {!needsTriage && picChanged && (
              <button
                type="button"
                data-testid="drawer-save-pic-btn"
                disabled={saving}
                onClick={async () => {
                  await onPatch(
                    {
                      assigneeIds: triageAssigneeIds,
                      assigneeId: triageAssigneeIds[0] || null,
                    },
                    "Đã cập nhật PIC & gửi thông báo cho thành viên!"
                  );
                }}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-3.5 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Lưu &amp; Giao PIC
              </button>
            )}
          </div>

          {needsTriage && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Phản hồi công khai gửi phòng ban đặt đơn (hiện trên link tra cứu):
                </label>
                <textarea
                  rows={2}
                  data-testid="drawer-external-triage-note"
                  value={publicNoteDraft}
                  onChange={(e) => setPublicNoteDraft(e.target.value)}
                  placeholder="VD: Team MKT đã tiếp nhận đơn và đang triển khai, dự kiến bàn giao trước 17h thứ 6..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="drawer-external-approve-btn"
                  disabled={saving}
                  onClick={async () => {
                    await onPatch(
                      {
                        action: "APPROVE_BRIEF",
                        assigneeIds: triageAssigneeIds,
                        assigneeId: triageAssigneeIds[0] || null,
                        externalPublicNote:
                          publicNoteDraft.trim() ||
                          "Team MKT đã tiếp nhận yêu cầu và đang triển khai đúng tiến độ.",
                      },
                      triageAssigneeIds.length > 0
                        ? "Đã duyệt tiếp nhận Đơn Ngoài Team & giao PIC cho thành viên!"
                        : "Đã duyệt tiếp nhận Đơn Ngoài Team!"
                    );
                  }}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Duyệt tiếp nhận &amp; Giao sản xuất
                </button>
                <button
                  type="button"
                  data-testid="drawer-external-request-info-btn"
                  disabled={saving}
                  onClick={async () => {
                    await onPatch(
                      {
                        action: "REQUEST_EXTERNAL_INFO",
                        externalPublicNote:
                          publicNoteDraft.trim() ||
                          "Nhờ phòng ban bổ sung thêm tư liệu / kích thước chi tiết để Team MKT tiến hành sản xuất.",
                      },
                      "Đã cập nhật yêu cầu bổ sung thông tin trên trang tra cứu!"
                    );
                  }}
                  className="rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 disabled:opacity-60 text-orange-900 px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Yêu cầu bổ sung thông tin
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Phản hồi công khai hiển thị trên trang tra cứu (khi không ở bước triage) */}
      {!needsTriage && (
        <div className="rounded-xl border border-blue-200/80 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-blue-900">
              <MessageSquareText className="w-3.5 h-3.5 text-blue-600" />
              Phản hồi công khai (hiển thị trên link tra cứu)
            </span>
            {isLeader && (
              <button
                type="button"
                data-testid="drawer-edit-public-note-btn"
                onClick={() => setEditingNote((v) => !v)}
                className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
              >
                {editingNote
                  ? "Hủy"
                  : task.externalPublicNote
                    ? "Chỉnh sửa"
                    : "+ Viết phản hồi"}
              </button>
            )}
          </div>

          {editingNote && isLeader ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {EXTERNAL_PUBLIC_NOTE_PRESETS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPublicNoteDraft(preset)}
                    className="rounded-md border border-blue-200 bg-blue-50/70 hover:bg-blue-100 px-2 py-0.5 text-[10.5px] font-semibold text-blue-800 cursor-pointer text-left"
                  >
                    Mẫu {idx + 1}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                data-testid="drawer-public-note-textarea"
                value={publicNoteDraft}
                onChange={(e) => setPublicNoteDraft(e.target.value)}
                placeholder="Nhập thông báo công khai cho phòng ban đặt đơn xem trên /order-ngoai..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  data-testid="drawer-save-public-note-btn"
                  disabled={saving}
                  onClick={async () => {
                    await onPatch(
                      { externalPublicNote: publicNoteDraft.trim() || null },
                      "Đã cập nhật phản hồi công khai cho phòng ban đặt đơn!"
                    );
                    setEditingNote(false);
                  }}
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                >
                  {saving ? "Đang lưu..." : "Lưu phản hồi"}
                </button>
              </div>
            </div>
          ) : task.externalPublicNote ? (
            <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
              {task.externalPublicNote}
            </p>
          ) : (
            <p className="text-[11px] text-slate-400 italic">
              Chưa có phản hồi công khai.{" "}
              {isLeader
                ? "Bấm '+ Viết phản hồi' để thông báo tiến độ hiển thị cho người đặt đơn."
                : "Leader có thể cập nhật ghi chú hiển thị cho phòng ban đặt đơn."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
