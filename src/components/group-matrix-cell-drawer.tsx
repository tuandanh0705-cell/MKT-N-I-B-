"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  MessageSquarePlus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import { getVnDateString } from "@/lib/dates";
import {
  DISPATCH_STATUS_META,
  GROUP_HEALTH_META,
  GROUP_RULE_META,
  GROUP_TYPE_META,
  type CommunityGroupHealthValue,
  type CommunityGroupItem,
  type GroupCommentLogItem,
  type GroupDispatchDeliverable,
  type GroupDispatchItem,
  type GroupDispatchStatusValue,
  type GroupSeedingBundle,
} from "@/lib/group-seeding";
import type { SimpleUser } from "@/types/crm";

export interface MatrixPostColumn {
  key: string;
  taskId: string | null;
  customTitle: string | null;
  code: string | null;
  title: string;
  caption: string | null;
  postFormat: string | null;
  status: string | null;
  scheduledPublishAt: string | null;
  createdAt: string;
  deliverables: GroupDispatchDeliverable[];
}

interface GroupMatrixCellDrawerProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  group: CommunityGroupItem | null;
  column: MatrixPostColumn | null;
  dispatch: GroupDispatchItem | null;
  cellComments: GroupCommentLogItem[];
  users: SimpleUser[];
  currentUserId: string;
  onBundleChange: (bundle: GroupSeedingBundle) => void;
  onOpenPostEditor?: (taskId: string) => void;
}

export function GroupMatrixCellDrawer({
  open,
  onClose,
  projectId,
  group,
  column,
  dispatch,
  cellComments,
  users,
  currentUserId,
  onBundleChange,
  onOpenPostEditor,
}: GroupMatrixCellDrawerProps) {
  const { showToast } = useToast();

  const [status, setStatus] = useState<GroupDispatchStatusValue>(
    dispatch?.status ?? "PENDING"
  );
  const [publishedUrl, setPublishedUrl] = useState(dispatch?.publishedUrl || "");
  const [proofImageUrl, setProofImageUrl] = useState(
    dispatch?.proofImageUrl || ""
  );
  const [accountUsed, setAccountUsed] = useState(dispatch?.accountUsed || "");
  const [customContent, setCustomContent] = useState(
    dispatch?.customContent || ""
  );
  const [note, setNote] = useState(dispatch?.note || "");
  const [picId, setPicId] = useState(dispatch?.picId || currentUserId);
  const [savingCell, setSavingCell] = useState(false);
  const [deletingCell, setDeletingCell] = useState(false);
  const [savingHealth, setSavingHealth] = useState(false);

  // Quick inline comment seeding for this exact (Group x Post) cell
  const [cmtCount, setCmtCount] = useState("5");
  const [cmtUrl, setCmtUrl] = useState("");
  const [cmtAccount, setCmtAccount] = useState("");
  const [cmtNote, setCmtNote] = useState("");
  const [savingCmt, setSavingCmt] = useState(false);

  const cellKey =
    open && group && column
      ? `${group.id}:${column.key}:${dispatch?.id ?? "new"}:${dispatch?.updatedAt ?? ""}`
      : "";
  const [prevCellKey, setPrevCellKey] = useState("");
  if (cellKey && prevCellKey !== cellKey) {
    setPrevCellKey(cellKey);
    setStatus(dispatch?.status ?? "PENDING");
    setPublishedUrl(dispatch?.publishedUrl || "");
    setProofImageUrl(dispatch?.proofImageUrl || "");
    setAccountUsed(dispatch?.accountUsed || "");
    setCustomContent(dispatch?.customContent || "");
    setNote(dispatch?.note || "");
    setPicId(dispatch?.picId || group?.picId || currentUserId);
    setCmtCount("5");
    setCmtUrl("");
    setCmtAccount(dispatch?.accountUsed || "");
    setCmtNote("");
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !group || !column || typeof document === "undefined") {
    return null;
  }

  const typeMeta = GROUP_TYPE_META[group.groupType];
  const healthMeta = GROUP_HEALTH_META[group.healthStatus];
  const ruleMeta = GROUP_RULE_META[group.postingRule];
  const effectiveCopyText =
    customContent.trim() || column.caption?.trim() || column.title;
  const totalCellComments = cellComments.reduce(
    (sum, c) => sum + c.commentCount,
    0
  );

  async function handleCopyAndOpen() {
    if (!group) return;
    try {
      await navigator.clipboard.writeText(effectiveCopyText);
      showToast(
        group.url
          ? `Đã copy nội dung & mở "${group.name}"!`
          : `Đã copy nội dung bài!`
      );
    } catch {
      showToast("Đã mở Group.", "info");
    }
    if (group.url) {
      window.open(group.url, "_blank", "noopener,noreferrer");
    }
  }

  async function handleQuickHealthChange(nextHealth: CommunityGroupHealthValue) {
    if (!group) return;
    setSavingHealth(true);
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
      showToast(
        `Đã đổi tình trạng "${group.name}" → ${GROUP_HEALTH_META[nextHealth].label}`
      );
    } finally {
      setSavingHealth(false);
    }
  }

  async function handleSaveCell(e: React.FormEvent) {
    e.preventDefault();
    if (!group || !column) return;
    setSavingCell(true);
    try {
      const autoStatus =
        publishedUrl.trim() && status === "PENDING" ? "PUBLISHED" : status;
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "UPSERT_CELL",
          groupId: group.id,
          taskId: column.taskId,
          customTitle: column.taskId ? null : column.customTitle || column.title,
          status: autoStatus,
          publishedUrl: publishedUrl.trim() || null,
          proofImageUrl: proofImageUrl.trim() || null,
          accountUsed: accountUsed.trim() || null,
          customContent: customContent.trim() || null,
          note: note.trim() || null,
          picId: picId || currentUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được dữ liệu ô này.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast(`Đã lưu ô "${group.name}" × "${column.title}"!`);
      onClose();
    } finally {
      setSavingCell(false);
    }
  }

  async function handleClearCell() {
    if (!dispatch) return;
    setDeletingCell(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dispatchIds: [dispatch.id] }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không xóa được dữ liệu ô.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast("Đã đặt lại ô về trạng thái trống.");
      onClose();
    } finally {
      setDeletingCell(false);
    }
  }

  async function handleAddCellComment(e: React.FormEvent) {
    e.preventDefault();
    if (!group || !column) return;
    setSavingCmt(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "COMMENT_LOG",
          groupIds: [group.id],
          taskId: column.taskId,
          commentCount: Math.max(1, Number(cmtCount) || 1),
          targetPostUrl: cmtUrl.trim() || null,
          accountUsed: cmtAccount.trim() || accountUsed.trim() || null,
          note: cmtNote.trim() || null,
          loggedDate: getVnDateString(),
          picId: picId || currentUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không ghi nhận được cmt seeding.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setCmtUrl("");
      setCmtNote("");
      showToast(`Đã ghi nhận +${Math.max(1, Number(cmtCount) || 1)} cmt seeding!`);
    } finally {
      setSavingCmt(false);
    }
  }

  return createPortal(
    <div
      data-testid="matrix-cell-drawer"
      className="fixed inset-0 z-[130] bg-slate-900/30 backdrop-blur-[1px] flex justify-end"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg h-full bg-white shadow-2xl border-l border-blue-100 flex flex-col overflow-hidden">
        {/* Header: Group × Bài viết */}
        <div className="px-5 py-4 border-b border-blue-100/80 bg-gradient-to-r from-[#F3FAFF] via-[#FFFDF7] to-[#ECFEFF] space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${typeMeta.badgeClass}`}
                >
                  <PlatformLogo platform={typeMeta.platformIcon} size="xs" />
                  {typeMeta.shortLabel}
                </span>
                <div className={savingHealth ? "opacity-50 pointer-events-none" : ""}>
                  <FilterSelectDropdown
                    value={group.healthStatus}
                    onChange={(v) =>
                      void handleQuickHealthChange(
                        v as CommunityGroupHealthValue
                      )
                    }
                    ariaLabel="Tình trạng group"
                    compact
                    wrapperClassName="w-auto inline-block"
                    leadingIcon={
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${healthMeta.dotClass}`}
                      />
                    }
                    buttonClassName={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${healthMeta.badgeClass}`}
                    options={[
                      { value: "HEALTHY", label: "Hoạt động tốt" },
                      { value: "WATCH", label: "Duyệt khó" },
                      { value: "RESTRICTED", label: "Bị chặn / Khóa" },
                      { value: "PAUSED", label: "Tạm dừng" },
                    ]}
                  />
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ruleMeta.badgeClass}`}
                >
                  {ruleMeta.shortLabel}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <h3 className="font-display text-base font-black text-slate-900 truncate">
                  {group.name}
                </h3>
                {group.url && (
                  <a
                    href={group.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 shrink-0"
                    title="Mở Group"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="text-xs font-bold text-teal-800 flex items-center gap-1.5">
                <span className="text-slate-400 font-semibold">Bài viết:</span>
                {column.code && (
                  <span className="font-mono text-[10.5px] bg-white border border-teal-200 px-1.5 py-0.5 rounded-md">
                    {column.code}
                  </span>
                )}
                <span className="truncate">{column.title}</span>
                {column.taskId && onOpenPostEditor && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPostEditor(column.taskId!);
                    }}
                    className="text-[10.5px] text-blue-600 hover:underline shrink-0 cursor-pointer"
                  >
                    Sửa bài gốc
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {group.ruleNote && (
            <div className="rounded-xl bg-amber-50/90 border border-amber-200/80 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
              Lưu ý luật group: {group.ruleNote}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* 1. Bài gốc + Ấn phẩm + Copy 1 chạm */}
          <div className="rounded-2xl border border-teal-100 bg-teal-50/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800">
                Nội dung gốc &amp; Ấn phẩm ({column.deliverables.length})
              </span>
              <button
                type="button"
                data-testid="drawer-copy-open-btn"
                onClick={() => void handleCopyAndOpen()}
                className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy bài{group.url ? " & Mở Group" : ""}
              </button>
            </div>

            {column.caption ? (
              <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 text-[11.5px] text-slate-700 whitespace-pre-line max-h-28 overflow-y-auto leading-relaxed">
                {column.caption}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 italic">
                Bài gốc chưa có caption — bạn có thể nhập ở ô nội dung riêng bên dưới hoặc sửa bài gốc.
              </div>
            )}

            {column.deliverables.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {column.deliverables.map((a) => (
                  <a
                    key={a.id}
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-blue-800 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <ImageIcon className="w-3 h-3 shrink-0" />
                    <span className="max-w-[170px] truncate">{a.label}</span>
                    <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* 2. Form cập nhật trạng thái & Link bài đã đăng cho ô này */}
          <form
            id="matrix-cell-form"
            onSubmit={handleSaveCell}
            className="space-y-3.5"
          >
            {/* 4 nút chọn Trạng thái 1 chạm */}
            <div>
              <label className="block font-extrabold text-slate-800 mb-1.5">
                Trạng thái bài đăng tại group này
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    "PENDING",
                    "WAITING_APPROVAL",
                    "PUBLISHED",
                    "REJECTED",
                  ] as const
                ).map((st) => {
                  const meta = DISPATCH_STATUS_META[st];
                  const active = status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      data-testid={`drawer-status-${st}`}
                      onClick={() => setStatus(st)}
                      className={`rounded-2xl border px-3 py-2 text-left font-extrabold inline-flex items-center justify-between gap-2 cursor-pointer transition ${
                        active
                          ? `${meta.badgeClass} ring-2 ring-teal-400 shadow-xs`
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${meta.dotClass}`}
                        />
                        {meta.label}
                      </span>
                      {active && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Link bài đã đăng */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Link bài đã đăng{" "}
                <span className="text-slate-400 font-normal">
                  (dán link tự chuyển sang Đã lên bài)
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    data-testid="drawer-published-url-input"
                    value={publishedUrl}
                    onChange={(e) => setPublishedUrl(e.target.value)}
                    placeholder={
                      group.groupType === "ZALO"
                        ? "Link nhóm / link bài hoặc để trống nếu chỉ xác nhận..."
                        : "https://facebook.com/groups/.../posts/..."
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-white pl-8 pr-3 py-2 focus:border-teal-500 focus:outline-none"
                  />
                </div>
                {publishedUrl.trim() && (
                  <a
                    href={
                      /^https?:\/\//i.test(publishedUrl.trim())
                        ? publishedUrl.trim()
                        : `https://${publishedUrl.trim()}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 shrink-0"
                    title="Mở link bài"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>

            {/* Chỉnh nhẹ mở bài / biến thể riêng */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Chỉnh nhẹ mở bài / Nội dung riêng cho group này{" "}
                <span className="text-slate-400 font-normal">
                  (để trống = dùng y bài gốc)
                </span>
              </label>
              <textarea
                rows={3}
                data-testid="drawer-custom-content-input"
                value={customContent}
                onChange={(e) => setCustomContent(e.target.value)}
                placeholder="VD: Chào các anh chị chủ shop, em chia sẻ lại case thực chiến..."
                className="w-full rounded-2xl border border-slate-200 bg-white p-3 focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nick / Tài khoản đăng
                </label>
                <input
                  type="text"
                  data-testid="drawer-account-input"
                  value={accountUsed}
                  onChange={(e) => setAccountUsed(e.target.value)}
                  placeholder="VD: Nick Lan 01, Zalo CSKH..."
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  PIC thực hiện
                </label>
                <FilterSelectDropdown
                  value={picId}
                  onChange={setPicId}
                  ariaLabel="PIC thực hiện"
                  buttonClassName="w-full justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                  options={[
                    { value: "", label: "Chưa gắn PIC" },
                    ...users.map((u) => ({ value: u.id, label: u.name })),
                  ]}
                />
              </div>
            </div>

            {group.groupType === "ZALO" && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Link ảnh chụp xác nhận đã đăng Zalo (tùy chọn)
                </label>
                <input
                  type="text"
                  value={proofImageUrl}
                  onChange={(e) => setProofImageUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Ghi chú kết quả / tương tác
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Có 5 cmt hỏi giá, 2 inbox..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
              />
            </div>
          </form>

          {/* 3. Đi Comment Seeding ngay tại ô này (cho Group Facebook) */}
          {group.groupType !== "ZALO" && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-violet-900 inline-flex items-center gap-1.5">
                  <MessageSquarePlus className="w-4 h-4 text-violet-600" />
                  Comment Seeding tại ô này
                </span>
                {totalCellComments > 0 && (
                  <span className="rounded-full bg-violet-100 text-violet-800 border border-violet-200 px-2.5 py-0.5 text-[11px] font-black">
                    Tổng +{totalCellComments} cmt
                  </span>
                )}
              </div>

              {cellComments.length > 0 && (
                <div className="space-y-1.5">
                  {cellComments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-violet-50/70 border border-violet-100 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-black text-violet-800 mr-1.5">
                          +{c.commentCount} cmt
                        </span>
                        <span className="text-slate-500 font-mono mr-1.5">
                          {c.loggedDate}
                        </span>
                        {c.accountUsed && (
                          <span className="text-slate-600 font-semibold">
                            · {c.accountUsed}
                          </span>
                        )}
                        {c.note && (
                          <div className="text-slate-600 truncate mt-0.5">
                            {c.note}
                          </div>
                        )}
                      </div>
                      {c.targetPostUrl && (
                        <a
                          href={c.targetPostUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:text-blue-800 shrink-0"
                          title="Mở link bài đã cmt"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleAddCellComment}
                className="rounded-2xl border border-violet-200/80 bg-violet-50/30 p-3 space-y-2"
              >
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">
                      Số cmt
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      data-testid="drawer-cmt-count-input"
                      value={cmtCount}
                      onChange={(e) => setCmtCount(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-extrabold focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">
                      Nick đi cmt
                    </label>
                    <input
                      type="text"
                      value={cmtAccount}
                      onChange={(e) => setCmtAccount(e.target.value)}
                      placeholder="VD: Nick Seeding 03"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={cmtUrl}
                  onChange={(e) => setCmtUrl(e.target.value)}
                  placeholder="Link bài đã vào cmt (tùy chọn)..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 focus:border-violet-500 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cmtNote}
                    onChange={(e) => setCmtNote(e.target.value)}
                    placeholder="Ghi chú kết quả cmt..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="drawer-cmt-submit-btn"
                    disabled={savingCmt}
                    className="rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 font-extrabold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {savingCmt ? "..." : "+ Ghi cmt"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/90 flex items-center justify-between gap-2 shrink-0">
          {dispatch ? (
            <button
              type="button"
              disabled={deletingCell}
              onClick={() => void handleClearCell()}
              className="rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deletingCell ? "Đang xóa..." : "Xóa ô"}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              Ô mới — bấm Lưu để ghi nhận
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              form="matrix-cell-form"
              data-testid="drawer-save-cell-btn"
              disabled={savingCell}
              className="clay-btn-ocean rounded-2xl px-5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCell ? "Đang lưu..." : "Lưu ô này"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
