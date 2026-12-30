"use client";

import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowDownUp,
  Check,
  ChevronDown,
  ClipboardPaste,
  Download,
  EyeOff,
  ListChecks,
  PenLine,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import type {
  ParsedSheetTimelineRow,
  ProjectContentOptionKind,
} from "@/lib/content-plan";

export type ContentCalendarSortMode = "TIME_DESC" | "TIME_ASC" | "MANUAL";
export type ContentCalendarBulkMode = "NONE" | "ARCHIVE" | "DELETE";

interface ContentCalendarToolbarProps {
  filteredCount: number;
  users: Array<{ id: string; name: string }>;
  availableMonths: string[];
  routeOptions: string[];
  searchQuery: string;
  onChangeSearchQuery: (v: string) => void;
  monthFilter: string;
  onChangeMonthFilter: (v: string) => void;
  picFilter: string;
  onChangePicFilter: (v: string) => void;
  routeFilter: string;
  onChangeRouteFilter: (v: string) => void;
  statusFilter: string;
  onChangeStatusFilter: (v: string) => void;
  sortMode: ContentCalendarSortMode;
  onChangeSortMode: (mode: ContentCalendarSortMode) => void;
  deleteMode: boolean;
  archiveMode: boolean;
  onSelectBulkMode: (mode: ContentCalendarBulkMode) => void;
  selectedDeleteCount: number;
  deletableCount: number;
  deleting: boolean;
  onToggleSelectAllDelete: () => void;
  onRequestDeleteSelected: () => void;
  selectedArchiveCount: number;
  archivableCount: number;
  archiving: boolean;
  onToggleSelectAllArchive: () => void;
  onRequestArchiveSelected: () => void;
  archivedCount: number;
  onOpenArchiveModal: () => void;
  pasteOpen: boolean;
  onTogglePasteOpen: () => void;
  pasteRaw: string;
  onChangePasteRaw: (v: string) => void;
  parsedPreviewCount: number;
  parsedPreviewRows?: ParsedSheetTimelineRow[];
  importing: boolean;
  onBulkImport: () => void;
  onToggleQuickAdd: () => void;
  onOpenNewEditor: () => void;
  onOpenOptionsModal?: (tab: ProjectContentOptionKind) => void;
  onOpenPullFromProjects?: () => void;
}

export function ContentCalendarToolbar({
  filteredCount,
  users,
  availableMonths,
  routeOptions,
  searchQuery,
  onChangeSearchQuery,
  monthFilter,
  onChangeMonthFilter,
  picFilter,
  onChangePicFilter,
  routeFilter,
  onChangeRouteFilter,
  statusFilter,
  onChangeStatusFilter,
  sortMode,
  onChangeSortMode,
  deleteMode,
  archiveMode,
  onSelectBulkMode,
  selectedDeleteCount,
  deletableCount,
  deleting,
  onToggleSelectAllDelete,
  onRequestDeleteSelected,
  selectedArchiveCount,
  archivableCount,
  archiving,
  onToggleSelectAllArchive,
  onRequestArchiveSelected,
  archivedCount,
  onOpenArchiveModal,
  pasteOpen,
  onTogglePasteOpen,
  pasteRaw,
  onChangePasteRaw,
  parsedPreviewCount,
  parsedPreviewRows = [],
  importing,
  onBulkImport,
  onToggleQuickAdd,
  onOpenNewEditor,
  onOpenOptionsModal,
  onOpenPullFromProjects,
}: ContentCalendarToolbarProps) {
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(
    null
  );
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const modeButtonRef = useRef<HTMLButtonElement | null>(null);

  const activeBulkMode: ContentCalendarBulkMode = archiveMode
    ? "ARCHIVE"
    : deleteMode
      ? "DELETE"
      : "NONE";

  function computeMenuPos() {
    const btn = modeButtonRef.current;
    if (!btn || typeof window === "undefined") return null;
    const rect = btn.getBoundingClientRect();
    const menuWidth = Math.min(240, window.innerWidth - 24);
    const preferredLeft =
      window.innerWidth >= 640 ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(
      12,
      Math.min(preferredLeft, window.innerWidth - menuWidth - 12)
    );
    return {
      top: rect.bottom + 6,
      left: clampedLeft,
    };
  }

  useEffect(() => {
    if (!modeMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        modeMenuRef.current &&
        !modeMenuRef.current.contains(e.target as Node)
      ) {
        setModeMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setModeMenuOpen(false);
    }
    function handleReposition() {
      const next = computeMenuPos();
      if (next) setMenuPos(next);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [modeMenuOpen]);

  function toggleModeMenu() {
    if (modeMenuOpen) {
      setModeMenuOpen(false);
      return;
    }
    setMenuPos(computeMenuPos());
    setModeMenuOpen(true);
  }

  function chooseMode(next: ContentCalendarBulkMode) {
    onSelectBulkMode(next);
    setModeMenuOpen(false);
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-sky-200/80 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-extrabold text-slate-900">
            📝 Nội dung chi tiết ({filteredCount})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenPullFromProjects && (
            <button
              type="button"
              data-testid="content-toolbar-pull-group-btn"
              onClick={onOpenPullFromProjects}
              title="Lấy bài viết từ dự án khác hoặc Fanpage sang Group & Seeding"
              className="rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Lấy bài dự án khác
            </button>
          )}
          {onOpenOptionsModal && (
            <button
              type="button"
              onClick={() => onOpenOptionsModal("ROUTES")}
              title="Tự điền / chỉnh sửa danh sách Tuyến, Nền tảng, Format riêng cho dự án này"
              className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Tùy chỉnh Option
            </button>
          )}

          {/* Nút gộp Chế độ (tùy chọn Ẩn / Xóa) */}
          <div ref={modeMenuRef} className="relative">
            <button
              ref={modeButtonRef}
              type="button"
              data-testid="content-mode-btn"
              aria-expanded={modeMenuOpen}
              aria-haspopup="menu"
              onClick={toggleModeMenu}
              className={`rounded-xl border px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                activeBulkMode === "ARCHIVE"
                  ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                  : activeBulkMode === "DELETE"
                    ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                    : "border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800"
              }`}
            >
              {activeBulkMode === "ARCHIVE" ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : activeBulkMode === "DELETE" ? (
                <Trash2 className="w-3.5 h-3.5" />
              ) : (
                <ListChecks className="w-3.5 h-3.5 text-slate-600" />
              )}
              <span>
                {activeBulkMode === "ARCHIVE"
                  ? "Chế độ: Ẩn"
                  : activeBulkMode === "DELETE"
                    ? "Chế độ: Xóa"
                    : "Chế độ"}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  modeMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {modeMenuOpen && (
              <div
                role="menu"
                data-testid="content-mode-menu"
                style={
                  menuPos
                    ? { top: `${menuPos.top}px`, left: `${menuPos.left}px` }
                    : undefined
                }
                className="fixed w-60 max-w-[calc(100vw-24px)] rounded-[22px] clay-popover p-1.5 z-50 space-y-1"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="content-mode-option-archive"
                  onClick={() => chooseMode("ARCHIVE")}
                  className={`w-full rounded-xl px-3 py-2 text-left transition flex items-start justify-between gap-2 cursor-pointer ${
                    activeBulkMode === "ARCHIVE"
                      ? "bg-amber-50 border border-amber-200"
                      : "hover:bg-amber-50/70 border border-transparent"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                      <EyeOff className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">
                        Ẩn
                      </div>
                      <div className="text-[10.5px] text-slate-500 leading-snug">
                        Chọn bài cất gọn vào Kho lưu trữ riêng
                      </div>
                    </div>
                  </div>
                  {activeBulkMode === "ARCHIVE" && (
                    <Check className="w-4 h-4 text-amber-700 shrink-0 mt-1" />
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="content-mode-option-delete"
                  onClick={() => chooseMode("DELETE")}
                  className={`w-full rounded-xl px-3 py-2 text-left transition flex items-start justify-between gap-2 cursor-pointer ${
                    activeBulkMode === "DELETE"
                      ? "bg-rose-50 border border-rose-200"
                      : "hover:bg-rose-50/70 border border-transparent"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Trash2 className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">
                        Xóa
                      </div>
                      <div className="text-[10.5px] text-slate-500 leading-snug">
                        Chọn bài chuyển vào Thùng rác
                      </div>
                    </div>
                  </div>
                  {activeBulkMode === "DELETE" && (
                    <Check className="w-4 h-4 text-rose-600 shrink-0 mt-1" />
                  )}
                </button>

                {activeBulkMode !== "NONE" && (
                  <div className="pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="content-mode-option-exit"
                      onClick={() => chooseMode("NONE")}
                      className="w-full rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-900 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Thoát chế độ hiện tại
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="open-content-archive-btn"
            onClick={onOpenArchiveModal}
            title="Mở Kho lưu trữ riêng chứa các bài viết đã ẩn"
            className="rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Archive className="w-3.5 h-3.5 text-slate-600" />
            <span>Kho lưu trữ</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                archivedCount > 0
                  ? "bg-amber-500 text-white"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {archivedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePasteOpen}
            className="rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Dán từ Sheet
          </button>
          <button
            type="button"
            onClick={onToggleQuickAdd}
            className="rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm dòng
          </button>
          <button
            type="button"
            onClick={onOpenNewEditor}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <PenLine className="w-3.5 h-3.5" />
            Viết bài mới
          </button>
        </div>
      </div>

      {/* Thanh chế độ hợp nhất (Chuyển nhanh Ẩn / Xóa + thao tác hàng loạt) */}
      {activeBulkMode !== "NONE" && (
        <div
          data-testid={
            activeBulkMode === "ARCHIVE"
              ? "archive-mode-banner"
              : "delete-mode-banner"
          }
          className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
            activeBulkMode === "ARCHIVE"
              ? "border-amber-200 bg-amber-50"
              : "border-rose-200 bg-rose-50"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Chuyển nhanh Ẩn <-> Xóa ngay trên thanh Chế độ */}
            <div
              role="group"
              aria-label="Chọn chế độ thao tác"
              className="inline-flex items-center rounded-lg border border-slate-200/90 bg-white p-0.5 shadow-2xs"
            >
              <button
                type="button"
                data-testid="banner-switch-archive-btn"
                onClick={() => onSelectBulkMode("ARCHIVE")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  activeBulkMode === "ARCHIVE"
                    ? "bg-amber-600 text-white"
                    : "text-slate-600 hover:bg-amber-50 hover:text-amber-900"
                }`}
              >
                <EyeOff className="w-3 h-3" />
                Ẩn
              </button>
              <button
                type="button"
                data-testid="banner-switch-delete-btn"
                onClick={() => onSelectBulkMode("DELETE")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  activeBulkMode === "DELETE"
                    ? "bg-rose-600 text-white"
                    : "text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                }`}
              >
                <Trash2 className="w-3 h-3" />
                Xóa
              </button>
            </div>

            {activeBulkMode === "ARCHIVE" ? (
              <span className="text-amber-950 font-semibold">
                Đã chọn <strong>{selectedArchiveCount}</strong> /{" "}
                {archivableCount} bài{" "}
                <span className="font-normal text-amber-800">
                  (bài ẩn sẽ cất gọn vào Kho lưu trữ riêng, không bị xóa)
                </span>
              </span>
            ) : (
              <span className="text-rose-900 font-semibold">
                Đã chọn <strong>{selectedDeleteCount}</strong> / {deletableCount}{" "}
                bài{" "}
                <span className="font-normal text-rose-700">
                  (chuyển vào Thùng rác)
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activeBulkMode === "ARCHIVE" ? (
              <>
                {archivableCount > 0 && (
                  <button
                    type="button"
                    onClick={onToggleSelectAllArchive}
                    className="rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                  >
                    {selectedArchiveCount === archivableCount
                      ? "Bỏ chọn hết"
                      : "Chọn tất cả"}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="archive-selected-btn"
                  disabled={selectedArchiveCount === 0 || archiving}
                  onClick={onRequestArchiveSelected}
                  className="rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-3 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <EyeOff className="w-3 h-3" />
                  {archiving
                    ? "Đang ẩn..."
                    : `Ẩn đã chọn (${selectedArchiveCount})`}
                </button>
              </>
            ) : (
              <>
                {deletableCount > 0 && (
                  <button
                    type="button"
                    onClick={onToggleSelectAllDelete}
                    className="rounded-lg border border-rose-200 bg-white hover:bg-rose-100 text-rose-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                  >
                    {selectedDeleteCount === deletableCount
                      ? "Bỏ chọn hết"
                      : "Chọn tất cả"}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="delete-selected-btn"
                  disabled={selectedDeleteCount === 0 || deleting}
                  onClick={onRequestDeleteSelected}
                  className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-3 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Xóa đã chọn ({selectedDeleteCount})
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="exit-bulk-mode-btn"
              onClick={() => onSelectBulkMode("NONE")}
              className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
            >
              Thoát
            </button>
          </div>
        </div>
      )}

      {/* Bộ lọc nhanh & Chế độ sắp xếp */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-100 text-xs">
        <div className="relative col-span-2 sm:col-span-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Tìm ý tưởng, bài viết..."
            className="w-full h-9 rounded-xl border border-slate-200 pl-8 pr-2.5 text-xs"
          />
        </div>
        <FilterSelectDropdown
          ariaLabel="Lọc theo tháng"
          value={monthFilter}
          onChange={onChangeMonthFilter}
          options={[
            { value: "ALL", label: "Tất cả tháng" },
            { value: "UNSCHEDULED", label: "⚠️ Chưa xếp lịch đăng" },
            ...availableMonths.map((m) => ({ value: m, label: `Tháng ${m}` })),
          ]}
        />
        <FilterSelectDropdown
          ariaLabel="Lọc theo PIC"
          value={picFilter}
          onChange={onChangePicFilter}
          options={[
            { value: "ALL", label: "Tất cả PIC" },
            { value: "MINE", label: "📌 Bài của tôi" },
            ...users.map((u) => ({ value: u.id, label: u.name })),
          ]}
        />
        <FilterSelectDropdown
          ariaLabel="Lọc theo Tuyến nội dung"
          value={routeFilter}
          onChange={onChangeRouteFilter}
          options={[
            { value: "ALL", label: "Tất cả Tuyến" },
            ...routeOptions.map((opt) => ({ value: opt, label: opt })),
          ]}
        />
        <FilterSelectDropdown
          ariaLabel="Lọc theo trạng thái"
          value={statusFilter}
          onChange={onChangeStatusFilter}
          options={[
            { value: "ALL", label: "Mọi trạng thái" },
            { value: "DRAFT", label: "Nháp" },
            { value: "BRIEF_REVIEW", label: "Duyệt Brief" },
            { value: "IN_PROGRESS", label: "Đang làm" },
            { value: "REQUESTER_REVIEW", label: "Chờ Order check" },
            { value: "WAITING_APPROVAL", label: "Chờ Leader duyệt" },
            { value: "REVISION_NEEDED", label: "Cần sửa lại" },
            { value: "APPROVED_FINAL", label: "Đã duyệt Final" },
            { value: "AIRED", label: "Đã Air / Đăng" },
            { value: "DONE", label: "Hoàn tất" },
          ]}
        />
        <div className="col-span-2 sm:col-span-1">
          <FilterSelectDropdown
            ariaLabel="Chế độ sắp xếp"
            value={sortMode}
            onChange={(v) => onChangeSortMode(v as ContentCalendarSortMode)}
            leadingIcon={
              <ArrowDownUp className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            }
            buttonClassName={
              sortMode === "MANUAL"
                ? "border-amber-300 bg-amber-50/70 text-amber-900 font-bold hover:border-amber-400"
                : "border-sky-200 bg-sky-50/60 text-sky-900 font-bold hover:border-sky-300"
            }
            chevronClassName={
              sortMode === "MANUAL" ? "text-amber-700" : "text-sky-600"
            }
            options={[
              { value: "TIME_DESC", label: "Muộn → Sớm" },
              { value: "TIME_ASC", label: "Sớm → Muộn" },
              { value: "MANUAL", label: "✋ Thủ công (Kéo thả)" },
            ]}
          />
        </div>
      </div>

      {/* Khung Paste Google Sheet */}
      {pasteOpen && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-emerald-950">
              📋 Dán các dòng copy từ Google Sheet (TIMELINE ĐĂNG BÀI):
            </div>
            <button
              type="button"
              onClick={onTogglePasteOpen}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-emerald-800 leading-relaxed">
            Bôi đen các hàng trong Google Sheet theo cột:{" "}
            <code>
              Ngày đăng | (Fix ngày đăng) | Tuyến nội dung | Nội dung | Nền tảng
              | Bài viết | Format | Deadline ảnh | Deadline content | Tình trạng
              | Link SP
            </code>{" "}
            rồi Ctrl+C → Ctrl+V vào đây. Tự động giữ nguyên bài viết nhiều dòng
            &amp; tự nhận diện cột <strong>Fix ngày đăng</strong>.
          </p>
          <textarea
            rows={4}
            data-testid="content-paste-sheet-textarea"
            value={pasteRaw}
            onChange={(e) => onChangePasteRaw(e.target.value)}
            placeholder={
              "17/11\tEDUCATE\tKhái niệm setup live\tFacebook\tLivestream chuyên nghiệp từ A-Z...\tẢnh\t17/11\t16/11"
            }
            className="w-full rounded-xl border border-emerald-200 bg-white p-2.5 text-xs font-mono"
          />

          {parsedPreviewRows.length > 0 && (
            <div
              data-testid="content-paste-preview-table"
              className="rounded-xl border border-emerald-200/90 bg-white overflow-x-auto"
            >
              <table className="w-full text-left border-collapse text-[11px] min-w-[680px]">
                <thead>
                  <tr className="bg-emerald-50/90 border-b border-emerald-100 text-emerald-900 font-extrabold">
                    <th className="py-1.5 px-2 w-8 text-center">#</th>
                    <th className="py-1.5 px-2 whitespace-nowrap">Ngày đăng</th>
                    <th className="py-1.5 px-2 whitespace-nowrap">Tuyến</th>
                    <th className="py-1.5 px-2">Nội dung (Tiêu đề)</th>
                    <th className="py-1.5 px-2 whitespace-nowrap">Nền tảng</th>
                    <th className="py-1.5 px-2 whitespace-nowrap">Bài viết</th>
                    <th className="py-1.5 px-2 whitespace-nowrap">Format</th>
                    <th className="py-1.5 px-2 whitespace-nowrap">Tình trạng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedPreviewRows.slice(0, 5).map((r, idx) => (
                    <tr key={`${idx}-${r.title.slice(0, 20)}`}>
                      <td className="py-1.5 px-2 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap font-semibold text-slate-700">
                        {r.publishDateIso
                          ? r.publishDateIso.slice(0, 10).split("-").reverse().join("/")
                          : "—"}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        {r.route ? (
                          <span className="rounded bg-sky-50 border border-sky-200 text-sky-800 px-1.5 py-0.5 font-bold">
                            {r.route}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-1.5 px-2 font-bold text-slate-900 max-w-[260px] truncate">
                        {r.title}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">
                        {r.platform}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap text-slate-500">
                        {r.caption
                          ? `${r.caption.length} ký tự`
                          : "Chưa có bài"}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">
                        {r.format}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">
                        {r.statusRaw || (r.caption ? "Đang làm" : "Nháp")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedPreviewRows.length > 5 && (
                <div className="px-2.5 py-1 bg-slate-50 border-t border-slate-100 text-[10.5px] font-semibold text-slate-500">
                  ... và {parsedPreviewRows.length - 5} bài viết khác sẵn sàng nhập.
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span
              data-testid="content-paste-detected-count"
              className="text-[11px] font-semibold text-emerald-900"
            >
              Nhận diện được: <strong>{parsedPreviewCount}</strong> dòng bài
              viết hợp lệ
            </span>
            <button
              type="button"
              disabled={importing || parsedPreviewCount === 0}
              onClick={onBulkImport}
              className="rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white px-4 py-1.5 text-xs font-bold cursor-pointer"
            >
              {importing
                ? "Đang nhập..."
                : `Nhập ${parsedPreviewCount} bài vào Lịch`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
