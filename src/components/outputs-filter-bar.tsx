"use client";

import { useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Crown,
  Download,
  Filter,
  Image as ImageIcon,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Settings2,
  User,
  X,
} from "lucide-react";
import { LogPose3DIcon, PirateAvatar } from "@/components/pirate-art";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import type { GeminiConfigInfo } from "@/lib/gemini-shared";
import type {
  OutputCategoryFilter,
  OutputReadinessFilter,
} from "@/lib/output-helpers";
import type { SimpleProject, SimpleUser } from "@/types/crm";

export type OutputsViewMode = "CARDS" | "GALLERY" | "TABLE";
export type OutputsPeriodFilter = "ALL" | "WEEK" | "MONTH" | "LAST_30";

export interface MemberStatSummary {
  total: number;
  withOutput: number;
  needsReview: number;
  contentCount: number;
  imageCount: number;
  videoCount: number;
  linkCount: number;
}

export interface OutputsSummaryCounts {
  total: number;
  withOutput: number;
  missingOutput: number;
  needsReview: number;
  approvedOrDone: number;
  revisionNeeded: number;
  contentTasks: number;
  contentWithCaption: number;
  imageTasks: number;
  imagePiecesTotal: number;
  videoTasks: number;
  otherTasks: number;
}

interface OutputsFilterBarProps {
  isLeader: boolean;
  isMediaProduction?: boolean;
  currentUserName: string;
  aiConfig: GeminiConfigInfo;
  projects: SimpleProject[];
  hasNoProjectTasks?: boolean;
  users: SimpleUser[];
  scopedTotalCount: number;
  memberStats: {
    map: Map<string, MemberStatSummary>;
    unassignedTotal: number;
  };
  summaryCounts: OutputsSummaryCounts;
  selectedMemberId: string;
  onSelectMemberId: (id: string) => void;
  onlyPendingMembers: boolean;
  onToggleOnlyPendingMembers: () => void;
  categoryFilter: OutputCategoryFilter;
  onSelectCategory: (cat: OutputCategoryFilter) => void;
  readinessFilter: OutputReadinessFilter;
  onSelectReadiness: (r: OutputReadinessFilter) => void;
  projectFilter: string;
  onChangeProjectFilter: (p: string) => void;
  periodFilter: OutputsPeriodFilter;
  onChangePeriodFilter: (p: OutputsPeriodFilter) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  viewMode: OutputsViewMode;
  onChangeViewMode: (m: OutputsViewMode) => void;
  refreshing: boolean;
  onRefresh: () => void;
  onExportCsv: () => void;
  onOpenAiAndStandards: () => void;
}

export function OutputsFilterBar({
  isLeader,
  isMediaProduction = false,
  currentUserName,
  aiConfig,
  projects,
  hasNoProjectTasks = false,
  users,
  scopedTotalCount,
  memberStats,
  summaryCounts,
  selectedMemberId,
  onSelectMemberId,
  onlyPendingMembers,
  onToggleOnlyPendingMembers,
  categoryFilter,
  onSelectCategory,
  readinessFilter,
  onSelectReadiness,
  projectFilter,
  onChangeProjectFilter,
  periodFilter,
  onChangePeriodFilter,
  searchQuery,
  onChangeSearchQuery,
  viewMode,
  onChangeViewMode,
  refreshing,
  onRefresh,
  onExportCsv,
  onOpenAiAndStandards,
}: OutputsFilterBarProps) {
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showMemberStrip, setShowMemberStrip] = useState(false);

  const activeAdvancedFilterCount = [
    selectedMemberId !== "ALL",
    categoryFilter !== "ALL",
    projectFilter !== "ALL",
    periodFilter !== "ALL",
    onlyPendingMembers,
  ].filter(Boolean).length;

  const visibleUsers = onlyPendingMembers
    ? users.filter((u) => {
        const st = memberStats.map.get(u.id);
        return (st?.needsReview ?? 0) > 0 || u.id === selectedMemberId;
      })
    : users;

  const readinessTabs: Array<{
    id: OutputReadinessFilter;
    label: string;
    count?: number;
    highlight?: boolean;
  }> = [
    {
      id: "NEEDS_REVIEW",
      label: isLeader ? "Cần duyệt ngay" : "Chờ tôi check (V1)",
      count: summaryCounts.needsReview,
      highlight: true,
    },
    { id: "ALL", label: "Tất cả", count: summaryCounts.total },
    { id: "HAS_OUTPUT", label: "Đã nộp", count: summaryCounts.withOutput },
    { id: "REVISION_NEEDED", label: "Cần sửa", count: summaryCounts.revisionNeeded },
    { id: "APPROVED_OR_DONE", label: "Đã duyệt / Xong", count: summaryCounts.approvedOrDone },
    { id: "MISSING_OUTPUT", label: "Chưa nộp", count: summaryCounts.missingOutput },
  ];

  return (
    <div className="clay-hero rounded-[28px] p-4 sm:p-5 space-y-3.5">
      {/* Row 1: Title + Gộp nút Leader */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/85 border border-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(37,99,235,0.2)]">
            <LogPose3DIcon className="w-9 h-9" />
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-black text-slate-900">
              {isLeader
                ? "Kiểm Tra & Duyệt Output"
                : isMediaProduction
                  ? "Kho Output Của Tôi"
                  : "Kiểm Tra & Output"}
            </h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold border bg-white/90 shadow-sm ${
                isLeader
                  ? "border-amber-200 text-amber-900"
                  : "border-sky-200 text-sky-800"
              }`}
            >
              {isLeader ? (
                <>
                  <Crown className="w-3 h-3 text-amber-500" />
                  Leader QC Toàn Team
                </>
              ) : (
                <>
                  <User className="w-3 h-3 text-sky-600" />
                  {currentUserName}
                </>
              )}
            </span>
            {isMediaProduction && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                {summaryCounts.total} task đã làm
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isLeader ? (
            <button
              type="button"
              onClick={onOpenAiAndStandards}
              className={`rounded-2xl px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition hover:-translate-y-0.5 ${
                aiConfig.configured
                  ? "clay-kpi-lavender text-violet-950"
                  : "clay-kpi-sun text-amber-950"
              }`}
            >
              <Settings2 className="w-3.5 h-3.5 text-violet-600" />
              Cài đặt AI &amp; Tiêu chuẩn ({aiConfig.activeStandardsCount ?? 0})
            </button>
          ) : !isMediaProduction ? (
            <span
              className={`rounded-2xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 ${
                aiConfig.configured
                  ? "clay-kpi-lavender text-violet-900"
                  : "clay-pill text-slate-500"
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              {aiConfig.configured ? "Gemini QC: Sẵn sàng" : "Gemini QC: Chưa bật"}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onExportCsv}
            className="clay-pill rounded-2xl hover:bg-emerald-50/70 text-slate-700 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition hover:-translate-y-0.5"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            CSV
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="clay-btn-ocean rounded-2xl disabled:opacity-60 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Làm mới
          </button>
        </div>
      </div>

      {/* Row 2: Tab hàng đợi duyệt & trạng thái Output — Clay Pill Track */}
      {!isMediaProduction && (
        <div className="relative border-b border-white/80 pb-3">
          <div className="flex sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar pr-8 sm:pr-0">
            {readinessTabs.map((tab) => {
              const active = readinessFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectReadiness(tab.id)}
                  className={`rounded-2xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition hover:-translate-y-0.5 cursor-pointer ${
                    active
                      ? tab.highlight
                        ? "clay-btn-primary"
                        : "clay-nav-active"
                      : tab.highlight && (tab.count ?? 0) > 0
                        ? "clay-kpi-peach text-rose-900"
                        : "bg-white/70 hover:bg-white text-slate-700 border border-white/80"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      active
                        ? tab.highlight
                          ? "bg-white/25 text-white"
                          : "bg-blue-600 text-white"
                        : tab.highlight && (tab.count ?? 0) > 0
                          ? "bg-rose-500 text-white"
                          : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {tab.count ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-3 w-8 bg-gradient-to-l from-[#EAF4FF] via-[#EAF4FF]/85 to-transparent"
          />
        </div>
      )}

      {/* Nút mở/thu gọn bộ lọc nâng cao trên Mobile để danh sách bài xuất hiện ngay */}
      {!isMediaProduction && (
        <div className="sm:hidden flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Tìm bài, mã task, link..."
              className="w-full h-9 rounded-2xl border border-white bg-white/90 focus:bg-white focus:border-blue-400 focus:outline-none pl-8 pr-7 text-xs text-slate-800 shadow-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            className={`rounded-2xl px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
              showMobileFilters || activeAdvancedFilterCount > 0
                ? "clay-kpi-sun text-amber-950"
                : "clay-pill text-slate-700"
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Bộ lọc</span>
            {activeAdvancedFilterCount > 0 && (
              <span className="rounded-full bg-blue-600 text-white px-1.5 text-[10px] font-black">
                {activeAdvancedFilterCount}
              </span>
            )}
            {showMobileFilters ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      )}

      {/* Thanh bộ lọc 1 dòng gọn gàng với FilterSelectDropdown 3D */}
      <div className={showMobileFilters ? "space-y-2.5" : "hidden sm:block space-y-2.5"}>
        {!isMediaProduction && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden sm:block relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                placeholder="Tìm bài viết, mã task, link..."
                className="w-full h-9 rounded-2xl border border-white bg-white/90 focus:bg-white focus:border-blue-400 focus:outline-none pl-9 pr-8 text-xs text-slate-800 shadow-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onChangeSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isLeader && (
              <div className="w-full sm:w-44">
                <FilterSelectDropdown
                  ariaLabel="Lọc theo nhân sự"
                  value={selectedMemberId}
                  onChange={onSelectMemberId}
                  buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                  options={[
                    { value: "ALL", label: `Tất cả nhân sự (${scopedTotalCount})` },
                    ...users.map((u) => {
                      const st = memberStats.map.get(u.id);
                      return {
                        value: u.id,
                        label: `${u.name}${st?.needsReview ? ` (${st.needsReview} chờ)` : ""}`,
                      };
                    }),
                    ...(memberStats.unassignedTotal > 0
                      ? [
                          {
                            value: "UNASSIGNED",
                            label: `Chưa gán (${memberStats.unassignedTotal})`,
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            )}

            <div className="w-full sm:w-36">
              <FilterSelectDropdown
                ariaLabel="Lọc theo loại output"
                value={categoryFilter}
                onChange={(v) => onSelectCategory(v as OutputCategoryFilter)}
                buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                options={[
                  { value: "ALL", label: `Mọi loại (${summaryCounts.total})` },
                  { value: "CONTENT", label: `Content (${summaryCounts.contentTasks})` },
                  { value: "IMAGE", label: `Ảnh (${summaryCounts.imageTasks})` },
                  { value: "VIDEO", label: `Video (${summaryCounts.videoTasks})` },
                  { value: "OTHER", label: `Web / Việc ngoài (${summaryCounts.otherTasks})` },
                ]}
              />
            </div>

            <div className="w-full sm:w-44">
              <FilterSelectDropdown
                ariaLabel="Lọc theo dự án"
                value={projectFilter}
                onChange={onChangeProjectFilter}
                buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                options={[
                  { value: "ALL", label: `Tất cả dự án (${projects.length})` },
                  ...projects.map((p) => ({ value: p.id, label: p.name })),
                  ...(hasNoProjectTasks || projectFilter === "__NO_PROJECT__"
                    ? [{ value: "__NO_PROJECT__", label: "Không thuộc dự án" }]
                    : []),
                ]}
              />
            </div>

            <div className="w-full sm:w-36">
              <FilterSelectDropdown
                ariaLabel="Lọc theo thời gian"
                value={periodFilter}
                onChange={(v) => onChangePeriodFilter(v as OutputsPeriodFilter)}
                buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                options={[
                  { value: "ALL", label: "Mọi thời gian" },
                  { value: "WEEK", label: "Tuần này" },
                  { value: "MONTH", label: "Tháng này" },
                  { value: "LAST_30", label: "30 ngày gần nhất" },
                ]}
              />
            </div>

            {isLeader && (
              <button
                type="button"
                onClick={() => setShowMemberStrip((v) => !v)}
                className={`h-9 rounded-2xl px-3 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  showMemberStrip || onlyPendingMembers
                    ? "clay-kpi-sun text-amber-950"
                    : "clay-pill text-slate-600 hover:bg-white"
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Thẻ nhân sự</span>
              </button>
            )}

            <div className="inline-flex rounded-2xl bg-white/80 border border-white p-1 gap-0.5 shrink-0 shadow-sm">
              <button
                type="button"
                onClick={() => onChangeViewMode("CARDS")}
                title="Thẻ chi tiết"
                className={`rounded-xl px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  viewMode === "CARDS"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 text-sky-600" />
                <span className="hidden xl:inline">Thẻ</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode("GALLERY")}
                title="Kho ấn phẩm"
                className={`rounded-xl px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  viewMode === "GALLERY"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden xl:inline">Ảnh</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode("TABLE")}
                title="Bảng đối chiếu"
                className={`rounded-xl px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  viewMode === "TABLE"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <List className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden xl:inline">Bảng</span>
              </button>
            </div>
          </div>
        )}

        {/* Dải thẻ nhân sự (chỉ mở khi Leader bấm nút Thẻ nhân sự) */}
        {isLeader && showMemberStrip && (
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-500">
                Chọn nhanh nhân sự:
              </span>
              <button
                type="button"
                onClick={onToggleOnlyPendingMembers}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold cursor-pointer transition ${
                  onlyPendingMembers
                    ? "border-rose-300 bg-rose-50 text-rose-800"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Filter className="w-3 h-3" />
                {onlyPendingMembers
                  ? "Đang lọc: Có bài chờ check"
                  : "Chỉ hiện người có bài chờ"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectMemberId("ALL")}
                className={`rounded-full border px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  selectedMemberId === "ALL"
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>Tất cả</span>
                <span className="text-[10px] opacity-80">({scopedTotalCount})</span>
              </button>
              {visibleUsers.map((u) => {
                const st = memberStats.map.get(u.id);
                const active = selectedMemberId === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onSelectMemberId(u.id)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      active
                        ? "border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200"
                        : "border-slate-200 bg-white text-slate-700 hover:border-amber-300"
                    }`}
                  >
                    <PirateAvatar
                      name={u.name}
                      color={u.avatarColor}
                      scope={u.departmentScope}
                      pirateCharacter={u.pirateCharacter}
                      size="sm"
                    />
                    <span>{u.name}</span>
                    {(st?.needsReview ?? 0) > 0 && (
                      <span className="rounded-full bg-rose-100 text-rose-700 px-1.5 py-0 text-[10px] font-extrabold">
                        {st?.needsReview}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
