"use client";

import { useState } from "react";
import { MultiAssigneePicker } from "@/components/multi-assignee-picker";
import { PlatformLogo } from "@/components/platform-logo";
import { PublishChannelInput } from "@/components/publish-channel-input";
import { CONTENT_PLATFORM_OPTIONS } from "@/lib/content-plan";
import { TASK_TYPE_META, isNoProjectSlug } from "@/lib/constants";
import { EXTERNAL_DEPARTMENT_PRESETS } from "@/lib/external-order";
import { parseVnDateTimeLocalToIso, toVnDateTimeLocalValue } from "@/lib/dates";
import { normalizePlatformSelectValue } from "@/lib/platform-meta";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import type { SimpleProject, SimpleUser, TaskItem } from "@/types/crm";
import type { TaskPriority, TaskType } from "@/generated/prisma/client";

interface TaskDrawerEditFormProps {
  task: TaskItem;
  users: SimpleUser[];
  projects?: SimpleProject[];
  canChangeProject?: boolean;
  canReassign?: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (
    payload: Record<string, unknown>,
    successToast: string
  ) => Promise<boolean | void>;
}

export function TaskDrawerEditForm({
  task,
  users,
  projects = [],
  canChangeProject = true,
  canReassign = true,
  saving,
  onCancel,
  onSave,
}: TaskDrawerEditFormProps) {
  const [editProjectId, setEditProjectId] = useState(
    isNoProjectSlug(task.project.slug) ? "" : task.project.id
  );
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description || "");
  const [editCaption, setEditCaption] = useState(task.caption || "");
  const [editPlatform, setEditPlatform] = useState(
    normalizePlatformSelectValue(task.platform)
  );
  const [editPublishChannel, setEditPublishChannel] = useState(
    task.publishChannel || ""
  );
  const [editTaskType, setEditTaskType] = useState<TaskType>(task.taskType);
  const [editPriority, setEditPriority] = useState<TaskPriority>(task.priority);
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>(() =>
    getTaskAssigneeIds(task)
  );
  const [editQuantity, setEditQuantity] = useState(task.quantity || 1);
  const [editDueAt, setEditDueAt] = useState(toVnDateTimeLocalValue(task.dueAt));
  const [editScheduleAt, setEditScheduleAt] = useState(
    toVnDateTimeLocalValue(task.scheduledPublishAt)
  );
  const [editOutsideDept, setEditOutsideDept] = useState(
    Boolean(task.isOutsideDepartment)
  );
  const [editTrackingOnly, setEditTrackingOnly] = useState(
    Boolean(task.isTrackingOnly)
  );
  const [editExtSender, setEditExtSender] = useState(
    task.externalSenderName || ""
  );
  const [editExtDepartment, setEditExtDepartment] = useState(
    task.externalDepartment || ""
  );
  const [editExtContact, setEditExtContact] = useState(
    task.externalContact || ""
  );
  const [editExtPublicNote, setEditExtPublicNote] = useState(
    task.externalPublicNote || ""
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      title: editTitle,
      description: editDescription,
      caption: editCaption,
      platform: editPlatform,
      publishChannel: editPublishChannel.trim() || null,
      taskType: editTaskType,
      isMediaOrder: TASK_TYPE_META[editTaskType]?.isMediaOrderDefault ?? false,
      isOutsideDepartment: editOutsideDept,
      externalSenderName: editOutsideDept ? editExtSender.trim() || null : null,
      externalDepartment: editOutsideDept
        ? editExtDepartment.trim() || null
        : null,
      externalContact: editOutsideDept ? editExtContact.trim() || null : null,
      externalPublicNote: editOutsideDept
        ? editExtPublicNote.trim() || null
        : null,
      priority: editPriority,
      quantity: editQuantity,
      dueAt: parseVnDateTimeLocalToIso(editDueAt),
      scheduledPublishAt: parseVnDateTimeLocalToIso(editScheduleAt),
    };
    if (canChangeProject) {
      payload.projectId = editProjectId || null;
      const isMediaKind =
        TASK_TYPE_META[editTaskType]?.isMediaOrderDefault ?? false;
      payload.isTrackingOnly =
        editTrackingOnly && !isMediaKind && !editOutsideDept;
    }
    if (canReassign) {
      payload.assigneeIds = editAssigneeIds;
      payload.assigneeId = editAssigneeIds[0] || null;
    }
    const ok = await onSave(payload, "Đã cập nhật thông tin công việc.");
    if (ok !== false) {
      onCancel();
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-blue-50/50 border border-blue-200 rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-800">
          Chỉnh sửa thông tin đầu việc
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-slate-500 hover:underline cursor-pointer"
        >
          Đóng
        </button>
      </div>

      {projects.length > 0 && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Dự án{" "}
            <span className="text-slate-400 font-normal">
              {canChangeProject
                ? "(tùy chọn)"
                : "(chỉ Leader / Phụ trách dự án được chuyển)"}
            </span>
          </label>
          <select
            data-testid="edit-task-project-select"
            disabled={!canChangeProject}
            value={editProjectId}
            onChange={(e) => setEditProjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
          >
            <option value="">— Không thuộc dự án nào —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Tiêu đề *
        </label>
        <input
          type="text"
          required
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Loại việc
          </label>
          <select
            value={editTaskType}
            onChange={(e) => {
              const nextType = e.target.value as TaskType;
              setEditTaskType(nextType);
              if (nextType === "OTHER" && editPlatform === "Fanpage") {
                setEditPlatform("Việc ngoài / Sự kiện");
              }
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
          >
            {Object.entries(TASK_TYPE_META).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
            <PlatformLogo platform={editPlatform} size="xs" />
            <span>{editTaskType === "OTHER" ? "Nhóm việc" : "Nền tảng"}</span>
          </label>
          <select
            value={normalizePlatformSelectValue(editPlatform)}
            onChange={(e) => setEditPlatform(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
          >
            {CONTENT_PLATFORM_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="Việc ngoài / Sự kiện">Việc ngoài / Sự kiện</option>
            {!CONTENT_PLATFORM_OPTIONS.includes(
              normalizePlatformSelectValue(
                editPlatform
              ) as (typeof CONTENT_PLATFORM_OPTIONS)[number]
            ) &&
              normalizePlatformSelectValue(editPlatform) !==
                "Việc ngoài / Sự kiện" && (
                <option value={editPlatform}>{editPlatform}</option>
              )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {editTaskType === "MEDIA_VIDEO"
              ? "Số lượng video"
              : editTaskType === "MEDIA_IMAGE"
                ? "Số lượng ảnh"
                : "Số lượng"}
          </label>
          <input
            type="number"
            min={1}
            max={50}
            value={editQuantity}
            onChange={(e) =>
              setEditQuantity(Math.max(1, Number(e.target.value)))
            }
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
          />
        </div>
      </div>

      <PublishChannelInput
        platform={editPlatform}
        value={editPublishChannel}
        onChange={setEditPublishChannel}
        compact
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Người thực hiện{" "}
            <span className="text-slate-400 font-normal">
              {canReassign
                ? "(chọn 1 hoặc nhiều)"
                : "(chỉ Leader / Phụ trách dự án đổi PIC)"}
            </span>
          </label>
          <MultiAssigneePicker
            users={users}
            value={editAssigneeIds}
            disabled={!canReassign}
            onChange={setEditAssigneeIds}
            placeholder="-- Chưa gán --"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Ưu tiên
          </label>
          <select
            value={editPriority}
            onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
          >
            <option value="LOW">Thấp</option>
            <option value="NORMAL">Bình thường</option>
            <option value="HIGH">Ưu tiên cao</option>
            <option value="URGENT">Gấp</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Deadline
          </label>
          <input
            type="datetime-local"
            value={editDueAt}
            onChange={(e) => setEditDueAt(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Ngày đăng dự kiến
          </label>
          <input
            type="datetime-local"
            value={editScheduleAt}
            onChange={(e) => setEditScheduleAt(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Brief / Yêu cầu chi tiết
        </label>
        <textarea
          rows={3}
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
        />
      </div>

      {!editTrackingOnly &&
        ((!TASK_TYPE_META[editTaskType]?.isMediaOrderDefault &&
          editTaskType !== "OTHER") ||
          Boolean(editCaption.trim())) && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nội dung bài viết / Caption ({editCaption.length} ký tự)
          </label>
          <textarea
            rows={5}
            data-testid="task-drawer-edit-caption"
            value={editCaption}
            onChange={(e) => setEditCaption(e.target.value)}
            placeholder="Soạn hoặc chỉnh sửa nội dung bài viết / caption..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed"
          />
        </div>
      )}

      {canChangeProject &&
        !TASK_TYPE_META[editTaskType]?.isMediaOrderDefault &&
        !editOutsideDept && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/75 p-3">
            <label className="inline-flex items-start gap-2 text-xs font-bold text-sky-950 cursor-pointer">
              <input
                type="checkbox"
                data-testid="edit-task-tracking-only-checkbox"
                checked={editTrackingOnly}
                onChange={(e) => setEditTrackingOnly(e.target.checked)}
                className="mt-0.5 rounded border-sky-300"
              />
              <span>
                📋 Phiếu giao việc / Theo dõi tiến độ{" "}
                <span className="font-medium text-sky-800">
                  (không đẩy vào Duyệt Output &amp; Nội dung chi tiết — thành viên viết bài riêng trong dự án)
                </span>
              </span>
            </label>
          </div>
        )}

      {/* Thông tin Đơn từ phòng ban khác */}
      <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 space-y-2.5">
        <label className="inline-flex items-center gap-2 text-xs font-bold text-orange-950 cursor-pointer">
          <input
            type="checkbox"
            checked={editOutsideDept}
            onChange={(e) => setEditOutsideDept(e.target.checked)}
            className="rounded border-orange-300"
          />
          Order từ phòng ban khác (Quy tắc D-7)
        </label>

        {editOutsideDept && (
          <div className="space-y-2 pt-1 border-t border-orange-200/80">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-orange-900 mb-0.5">
                  Người yêu cầu
                </label>
                <input
                  type="text"
                  value={editExtSender}
                  onChange={(e) => setEditExtSender(e.target.value)}
                  placeholder="VD: Anh Minh"
                  className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-orange-900 mb-0.5">
                  Phòng ban
                </label>
                <input
                  type="text"
                  list="edit-ext-dept-list"
                  value={editExtDepartment}
                  onChange={(e) => setEditExtDepartment(e.target.value)}
                  placeholder="VD: Agency, BD, UNI, MCN, HR/KT"
                  className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <datalist id="edit-ext-dept-list">
                  {EXTERNAL_DEPARTMENT_PRESETS.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-orange-900 mb-0.5">
                  SĐT / Zalo / Email
                </label>
                <input
                  type="text"
                  value={editExtContact}
                  onChange={(e) => setEditExtContact(e.target.value)}
                  placeholder="0912..."
                  className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-orange-900 mb-0.5">
                Phản hồi công khai gửi phòng ban (hiển thị trên trang tra cứu)
              </label>
              <input
                type="text"
                value={editExtPublicNote}
                onChange={(e) => setEditExtPublicNote(e.target.value)}
                placeholder="VD: Team MKT đang thiết kế, dự kiến bàn giao thứ 6..."
                className="w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
        >
          Hủy
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-xs font-bold cursor-pointer"
        >
          {saving ? "Đang lưu..." : "Lưu thay đổi"}
        </button>
      </div>
    </form>
  );
}
