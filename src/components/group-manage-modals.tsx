"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Search, Trash2, X } from "lucide-react";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import {
  DEFAULT_GROUP_CADENCES,
  GROUP_HEALTH_META,
  GROUP_RULE_META,
  GROUP_TYPE_META,
  formatMemberCount,
  parseBulkGroupsText,
  type CommunityGroupHealthValue,
  type CommunityGroupItem,
  type CommunityGroupRuleValue,
  type CommunityGroupTypeValue,
  type GroupSeedingBundle,
} from "@/lib/group-seeding";
import type { SimpleUser } from "@/types/crm";

/* =========================================================================
   1. MODAL THÊM / SỬA 1 GROUP (Bấm thẳng tên Group ở cột trái là mở ngay)
   ========================================================================= */
interface GroupEditorModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  editingGroup: CommunityGroupItem | null;
  defaultType?: CommunityGroupTypeValue;
  users: SimpleUser[];
  currentUserId: string;
  onBundleChange: (bundle: GroupSeedingBundle) => void;
  onRequestRemove?: (group: CommunityGroupItem) => void;
}

export function GroupEditorModal({
  open,
  onClose,
  projectId,
  editingGroup,
  defaultType = "FB_SEEDING",
  users,
  currentUserId,
  onBundleChange,
  onRequestRemove,
}: GroupEditorModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [groupType, setGroupType] =
    useState<CommunityGroupTypeValue>(defaultType);
  const [category, setCategory] = useState("");
  const [members, setMembers] = useState("");
  const [postingRule, setPostingRule] =
    useState<CommunityGroupRuleValue>("OPEN");
  const [healthStatus, setHealthStatus] =
    useState<CommunityGroupHealthValue>("HEALTHY");
  const [cadence, setCadence] = useState("3 bài / tuần");
  const [ruleNote, setRuleNote] = useState("");
  const [zaloGroupId, setZaloGroupId] = useState("");
  const [picId, setPicId] = useState(currentUserId);
  const [saving, setSaving] = useState(false);

  const openKey = open
    ? `${editingGroup?.id ?? "new"}:${defaultType}:${editingGroup?.updatedAt ?? ""}`
    : "";
  const [prevKey, setPrevKey] = useState("");
  if (openKey && prevKey !== openKey) {
    setPrevKey(openKey);
    if (editingGroup) {
      setName(editingGroup.name);
      setUrl(editingGroup.url || "");
      setGroupType(editingGroup.groupType);
      setCategory(editingGroup.category || "");
      setMembers(
        editingGroup.memberCount > 0 ? String(editingGroup.memberCount) : ""
      );
      setPostingRule(editingGroup.postingRule);
      setHealthStatus(editingGroup.healthStatus);
      setCadence(editingGroup.targetCadence || "3 bài / tuần");
      setRuleNote(editingGroup.ruleNote || "");
      setZaloGroupId(editingGroup.zaloGroupId || "");
      setPicId(editingGroup.picId || "");
    } else {
      setName("");
      setUrl("");
      setGroupType(defaultType);
      setCategory("");
      setMembers("");
      setPostingRule(
        defaultType === "FB_SEEDING" ? "APPROVAL_REQUIRED" : "OPEN"
      );
      setHealthStatus("HEALTHY");
      setCadence(defaultType === "FB_ADMIN" ? "Hằng ngày" : "3 bài / tuần");
      setRuleNote("");
      setZaloGroupId("");
      setPicId(currentUserId);
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast("Vui lòng nhập tên group.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(editingGroup ? { groupId: editingGroup.id } : {}),
        name: name.trim(),
        url: url.trim() || null,
        groupType,
        category: category.trim() || null,
        memberCount: Number(members.replace(/[^\d]/g, "")) || 0,
        postingRule,
        healthStatus,
        targetCadence: cadence.trim() || null,
        ruleNote: ruleNote.trim() || null,
        zaloGroupId: groupType === "ZALO" ? zaloGroupId.trim() || null : null,
        picId: picId || null,
      };
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: editingGroup ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được group.", "error");
        return;
      }
      onBundleChange(data.bundle);
      onClose();
      showToast(
        editingGroup
          ? `Đã cập nhật "${name.trim()}".`
          : `Đã thêm "${name.trim()}"!`
      );
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      data-testid="group-editor-modal"
      className="fixed inset-0 z-[130] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="clay-modal w-full max-w-xl max-h-[92vh] rounded-[28px] overflow-hidden flex flex-col"
      >
        <div className="px-5 py-4 border-b border-blue-100/80 bg-gradient-to-r from-[#F3FAFF] via-[#FFFDF7] to-[#ECFEFF] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-black text-slate-900">
              {editingGroup ? "Sửa thông tin Group" : "Thêm Group mới"}
            </h3>
            <p className="text-xs text-slate-500">
              Phân loại FB Admin, FB Seeding hoặc Zalo
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-2xl bg-white border border-slate-200 text-slate-500 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2">
            {(["FB_ADMIN", "FB_SEEDING", "ZALO"] as const).map((t) => {
              const meta = GROUP_TYPE_META[t];
              const active = groupType === t;
              return (
                <button
                  key={t}
                  type="button"
                  data-testid={`group-editor-type-${t}`}
                  onClick={() => {
                    setGroupType(t);
                    if (t === "ZALO" && postingRule === "COMMENT_ONLY") {
                      setPostingRule("OPEN");
                    }
                    if (t === "FB_ADMIN" && postingRule === "ADMIN_ONLY") {
                      setPostingRule("OPEN");
                    }
                  }}
                  className={`rounded-2xl border p-2.5 text-left space-y-0.5 cursor-pointer transition ${
                    active
                      ? "border-teal-500 bg-teal-50/80 ring-2 ring-teal-200"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
                    <PlatformLogo platform={meta.platformIcon} size="xs" />
                    {meta.shortLabel}
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    {t === "FB_ADMIN"
                      ? "Group mình làm QTV"
                      : t === "FB_SEEDING"
                        ? "Đăng bài & đi cmt"
                        : "Nhóm Zalo đăng bài"}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                Tên Group <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                data-testid="group-editor-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Cộng đồng Chủ Shop Thực Chiến..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 font-semibold focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                {groupType === "ZALO"
                  ? "Link mời nhóm Zalo"
                  : "Link Facebook Group"}
              </label>
              <input
                type="text"
                data-testid="group-editor-url-input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={
                  groupType === "ZALO"
                    ? "https://zalo.me/g/..."
                    : "https://facebook.com/groups/..."
                }
                className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Ngành / Tệp khách
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="VD: Mẹ & Bé, Sàn TMĐT..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Quy mô thành viên
              </label>
              <input
                type="number"
                min={0}
                value={members}
                onChange={(e) => setMembers(e.target.value)}
                placeholder="VD: 25000"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Quy chế đăng
              </label>
              <FilterSelectDropdown
                value={postingRule}
                onChange={(v) => setPostingRule(v as CommunityGroupRuleValue)}
                ariaLabel="Quy chế đăng"
                buttonClassName="w-full justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                options={
                  groupType === "ZALO"
                    ? [
                        { value: "OPEN", label: "Mở chat / Tự do đăng" },
                        { value: "ADMIN_ONLY", label: "Chỉ trưởng nhóm nhắn" },
                        { value: "APPROVAL_REQUIRED", label: "Kiểm duyệt gắt" },
                      ]
                    : [
                        { value: "OPEN", label: "Tự do đăng bài" },
                        { value: "APPROVAL_REQUIRED", label: "Chờ Admin duyệt" },
                        { value: "COMMENT_ONLY", label: "Chỉ đi cmt seeding" },
                      ]
                }
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Tình trạng hiện tại
              </label>
              <FilterSelectDropdown
                value={healthStatus}
                onChange={(v) =>
                  setHealthStatus(v as CommunityGroupHealthValue)
                }
                ariaLabel="Tình trạng hiện tại"
                buttonClassName="w-full justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                options={[
                  { value: "HEALTHY", label: "Hoạt động tốt" },
                  { value: "WATCH", label: "Duyệt khó / Bóp reach" },
                  { value: "RESTRICTED", label: "Bị chặn / Khóa chat" },
                  { value: "PAUSED", label: "Tạm dừng" },
                ]}
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Tần suất mục tiêu
              </label>
              <FilterSelectDropdown
                value={cadence}
                onChange={setCadence}
                ariaLabel="Tần suất mục tiêu"
                buttonClassName="w-full justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                options={DEFAULT_GROUP_CADENCES.map((c) => ({
                  value: c,
                  label: c,
                }))}
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                PIC phụ trách
              </label>
              <FilterSelectDropdown
                value={picId}
                onChange={setPicId}
                ariaLabel="PIC phụ trách"
                buttonClassName="w-full justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                options={[
                  { value: "", label: "Chưa gắn PIC" },
                  ...users.map((u) => ({ value: u.id, label: u.name })),
                ]}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                Ghi chú luật đăng
              </label>
              <textarea
                rows={2}
                value={ruleNote}
                onChange={(e) => setRuleNote(e.target.value)}
                placeholder="VD: Không gắn link trực tiếp vào bài, bỏ link xuống comment..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 focus:border-teal-500 focus:outline-none"
              />
            </div>

            {groupType === "ZALO" && (
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-500 mb-1">
                  Zalo OA Group ID (tùy chọn — dùng nếu bật tự động Zalo OA sau này)
                </label>
                <input
                  type="text"
                  value={zaloGroupId}
                  onChange={(e) => setZaloGroupId(e.target.value)}
                  placeholder="VD: f414c8f76fa586fbdfb4"
                  className="w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-[11px]"
                />
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2">
          {editingGroup && onRequestRemove ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestRemove(editingGroup);
              }}
              className="rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Gỡ khỏi dự án
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              data-testid="group-editor-submit-btn"
              disabled={saving}
              className="clay-btn-ocean rounded-2xl px-5 py-2 text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {saving
                ? "Đang lưu..."
                : editingGroup
                  ? "Lưu thay đổi"
                  : "+ Thêm Group"}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}

/* =========================================================================
   2. MODAL DÁN HÀNG LOẠT TỪ EXCEL / GOOGLE SHEET
   ========================================================================= */
interface GroupBulkImportModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  defaultType?: CommunityGroupTypeValue;
  currentUserId: string;
  onBundleChange: (bundle: GroupSeedingBundle) => void;
}

export function GroupBulkImportModal({
  open,
  onClose,
  projectId,
  defaultType = "FB_SEEDING",
  currentUserId,
  onBundleChange,
}: GroupBulkImportModalProps) {
  const { showToast } = useToast();
  const [rawText, setRawText] = useState("");
  const [fallbackType, setFallbackType] =
    useState<CommunityGroupTypeValue>(defaultType);
  const [importing, setImporting] = useState(false);

  const [prevOpen, setPrevOpen] = useState(false);
  if (open && !prevOpen) {
    setPrevOpen(true);
    setRawText("");
    setFallbackType(defaultType);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  const parsed = useMemo(
    () => parseBulkGroupsText(rawText, fallbackType),
    [rawText, fallbackType]
  );

  if (!open || typeof document === "undefined") return null;

  async function handleImport() {
    if (parsed.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "BULK_CREATE",
          defaultPicId: currentUserId,
          groups: parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không nhập được danh sách group.", "error");
        return;
      }
      onBundleChange(data.bundle);
      onClose();
      showToast(
        `Đã thêm ${data.createdCount} group mới${
          data.linkedExistingCount > 0
            ? ` & gắn ${data.linkedExistingCount} group có sẵn`
            : ""
        }!`
      );
    } finally {
      setImporting(false);
    }
  }

  return createPortal(
    <div
      data-testid="matrix-bulk-import-modal"
      className="fixed inset-0 z-[130] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="clay-modal w-full max-w-2xl max-h-[90vh] rounded-[28px] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-blue-100 bg-gradient-to-r from-[#F3FAFF] via-[#FFFDF7] to-[#ECFEFF] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-black text-slate-900">
              Dán danh sách Group từ Excel / Google Sheet
            </h3>
            <p className="text-xs text-slate-500">
              Mỗi dòng 1 group (Tab, <code>|</code> hoặc <code>;</code>) — tự nhận diện FB Admin, FB Seeding, Zalo
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-2xl bg-white border border-slate-200 text-slate-500 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-bold text-slate-700">Loại mặc định:</span>
            <FilterSelectDropdown
              value={fallbackType}
              onChange={(v) => setFallbackType(v as CommunityGroupTypeValue)}
              ariaLabel="Loại mặc định"
              wrapperClassName="w-48"
              buttonClassName="rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
              options={[
                { value: "FB_SEEDING", label: "FB Group Seeding" },
                { value: "FB_ADMIN", label: "FB Group Admin" },
                { value: "ZALO", label: "Group Zalo" },
              ]}
            />
          </div>

          <textarea
            rows={6}
            data-testid="matrix-bulk-paste-textarea"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Hội Chủ Shop Admin | https://facebook.com/groups/abc | FB Admin | Sàn TMĐT | 30k | Tự do\nHội Seeding Mẹ Bé | https://facebook.com/groups/def | FB Seeding | Mẹ và bé | 90k | Chờ duyệt\nNhóm Zalo Khách Sỉ | https://zalo.me/g/xyz | Zalo | Gia dụng | 900 | Tự do`}
            className="w-full rounded-2xl border border-slate-200 bg-white p-3 font-mono text-[11.5px] focus:border-teal-500 focus:outline-none"
          />

          {parsed.length > 0 && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-3 space-y-1.5">
              <div className="font-extrabold text-teal-900">
                Nhận diện được {parsed.length} group hợp lệ
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1">
                {parsed.slice(0, 25).map((r, i) => (
                  <div
                    key={`${r.name}-${i}`}
                    className="rounded-xl bg-white border border-slate-200 px-2.5 py-1 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="font-bold text-slate-800 truncate">
                      {r.name}
                    </span>
                    <span className="text-[10.5px] font-bold text-teal-800 shrink-0">
                      {GROUP_TYPE_META[r.groupType].shortLabel} ·{" "}
                      {GROUP_RULE_META[r.postingRule].shortLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            data-testid="matrix-bulk-import-submit-btn"
            disabled={importing || parsed.length === 0}
            onClick={() => void handleImport()}
            className="clay-btn-ocean rounded-2xl px-5 py-2 text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {importing ? "Đang nhập..." : `Nhập ${parsed.length} Group`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* =========================================================================
   3. MODAL CHỌN GROUP TỪ KHO DÙNG CHUNG CÁC DỰ ÁN KHÁC
   ========================================================================= */
interface GroupSharedPickerModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  sharedGroups: CommunityGroupItem[];
  onBundleChange: (bundle: GroupSeedingBundle) => void;
}

export function GroupSharedPickerModal({
  open,
  onClose,
  projectId,
  sharedGroups,
  onBundleChange,
}: GroupSharedPickerModalProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [attaching, setAttaching] = useState(false);

  const [prevOpen, setPrevOpen] = useState(false);
  if (open && !prevOpen) {
    setPrevOpen(true);
    setSearch("");
    setPickedIds([]);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  if (!open || typeof document === "undefined") return null;

  const visible = sharedGroups.filter(
    (g) =>
      !search.trim() ||
      `${g.name} ${g.category || ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );

  async function handleAttach() {
    if (pickedIds.length === 0) return;
    setAttaching(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ATTACH", groupIds: pickedIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không gắn được group từ kho chung.", "error");
        return;
      }
      onBundleChange(data.bundle);
      onClose();
      showToast(`Đã gắn ${data.attachedCount} group vào dự án!`);
    } finally {
      setAttaching(false);
    }
  }

  return createPortal(
    <div
      data-testid="group-shared-picker-modal"
      className="fixed inset-0 z-[130] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="clay-modal w-full max-w-xl max-h-[85vh] rounded-[28px] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-blue-100 bg-gradient-to-r from-[#F3FAFF] via-[#FFFDF7] to-[#ECFEFF] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-black text-slate-900">
              Chọn Group từ Kho dùng chung ({sharedGroups.length})
            </h3>
            <p className="text-xs text-slate-500">
              Tái sử dụng group đã nhập ở các dự án khác
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-2xl bg-white border border-slate-200 text-slate-500 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5 flex-1 overflow-y-auto">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên group, ngành..."
              className="w-full rounded-2xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs focus:border-teal-500 focus:outline-none"
            />
          </div>
          {visible.map((g) => {
            const checked = pickedIds.includes(g.id);
            const meta = GROUP_TYPE_META[g.groupType];
            return (
              <button
                key={g.id}
                type="button"
                onClick={() =>
                  setPickedIds((prev) =>
                    prev.includes(g.id)
                      ? prev.filter((x) => x !== g.id)
                      : [...prev, g.id]
                  )
                }
                className={`w-full rounded-xl border px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                  checked
                    ? "bg-teal-50 border-teal-400"
                    : "bg-white border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      checked
                        ? "bg-teal-600 border-teal-600 text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <PlatformLogo platform={meta.platformIcon} size="xs" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {g.name}
                    </div>
                    <div className="text-[10.5px] text-slate-500">
                      {meta.shortLabel}
                      {g.memberCount > 0
                        ? ` · ${formatMemberCount(g.memberCount)}`
                        : ""}
                    </div>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${GROUP_HEALTH_META[g.healthStatus].badgeClass}`}
                >
                  {GROUP_HEALTH_META[g.healthStatus].shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={attaching || pickedIds.length === 0}
            onClick={() => void handleAttach()}
            className="clay-btn-ocean rounded-2xl px-5 py-2 text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {attaching ? "Đang gắn..." : `Gắn ${pickedIds.length} Group`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
