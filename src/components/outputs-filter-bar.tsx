"use client";

import { useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronUp,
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
import { PirateAvatar } from "@/components/pirate-art";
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
      label: isLeader ? "Cần duyệt" : "Chờ check (V1)",
      count: summaryCounts.needsReview,
      highlight: true,
    },
    { id: "ALL", label: "Tất cả", count: summaryCounts.total },
    { id: "HAS_OUTPUT", label: "Đã nộp", count: summaryCounts.withOutput },
    { id: "REVISION_NEEDED", label: "Cần sửa", count: summaryCounts.revisionNeeded },
    { id: "APPROVED_OR_DONE", label: "Đã duyệt", count: summaryCounts.approvedOrDone },
    { id: "MISSING_OUTPUT", label: "Chưa nộp", count: summaryCounts.missingOutput },
  ];

  return (
    <div className="clay-hero rounded-[20px] p-3 sm:p-3.5 space-y-2.5">
      {/* Row 1: Tab hàng đợi duyệt (trái) + Công cụ AI/CSV/Làm mới (phải) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {isMediaProduction ? (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-display text-sm sm:text-base font-black text-slate-900">
              Kho Output • {currentUserName}
            </span>
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              {summaryCounts.total} task đã làm
            </span>
          </div>
        ) : (
          <div className="relative min-w-0 flex-1">
            <div className="flex sm:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar pr-6 sm:pr-0">
              {readinessTabs.map((tab) => {
                const active = readinessFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectReadiness(tab.id)}
                    className={`rounded-xl px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition cursor-pointer ${
                      active
                        ? tab.highlight
                          ? "clay-btn-primary"
                          : "clay-nav-active"
                        : tab.highlight && (tab.count ?? 0) > 0
                          ? "clay-kpi-peach text-rose-900"
                          : "bg-white/75 hover:bg-white text-slate-700 border border-white/80"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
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
              className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-0 w-6 bg-gradient-to-l from-[#EAF4FF] via-[#EAF4FF]/85 to-transparent"
            />
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {isLeader ? (
            <button
              type="button"
              onClick={onOpenAiAndStandards}
              title="Cài đặt AI Gemini & Tiêu chuẩn kiểm duyệt"
              className={`rounded-xl px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                aiConfig.configured
                  ? "clay-kpi-lavender text-violet-950"
                  : "clay-kpi-sun text-amber-950"
              }`}
            >
              <Settings2 className="w-3.5 h-3.5 text-violet-600" />
              <span>AI &amp; QC ({aiConfig.activeStandardsCount ?? 0})</span>
            </button>
          ) : !isMediaProduction ? (
            <span
              title={currentUserName}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 ${
                aiConfig.configured
                  ? "clay-kpi-lavender text-violet-900"
                  : "clay-pill text-slate-500"
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              {aiConfig.configured ? "AI sẵn sàng" : "AI chưa bật"}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onExportCsv}
            title="Xuất bảng CSV"
            className="clay-pill rounded-xl hover:bg-emerald-50/70 text-slate-700 px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            title="Làm mới dữ liệu"
            className="clay-btn-ocean rounded-xl disabled:opacity-60 px-2.5 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
        </div>
      </div>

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
              className="w-full h-8 rounded-xl border border-white bg-white/90 focus:bg-white focus:border-blue-400 focus:outline-none pl-8 pr-7 text-xs text-slate-800 shadow-sm"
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
            className={`rounded-xl px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
              showMobileFilters || activeAdvancedFilterCount > 0
                ? "clay-kpi-sun text-amber-950"
                : "clay-pill text-slate-700"
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Lọc</span>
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

      {/* Row 2: Thanh bộ lọc 1 dòng gọn gàng */}
      <div className={showMobileFilters ? "space-y-2" : "hidden sm:block space-y-2"}>
        {!isMediaProduction && (
          <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5">
            <div className="hidden sm:block relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-blue-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                placeholder="Tìm bài, mã task, link..."
                className="w-full h-8 rounded-xl border border-white bg-white/90 focus:bg-white focus:border-blue-400 focus:outline-none pl-8 pr-7 text-xs text-slate-800 shadow-2xs"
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

            {isLeader && (
              <div className="w-full sm:w-[152px] shrink-0">
                <FilterSelectDropdown
                  ariaLabel="Lọc theo nhân sự"
                  value={selectedMemberId}
                  onChange={onSelectMemberId}
                  buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                  options={[
                    { value: "ALL", label: `Nhân sự (${scopedTotalCount})` },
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

            <div className="w-full sm:w-[126px] shrink-0">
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
                  { value: "OTHER", label: `Khác (${summaryCounts.otherTasks})` },
                ]}
              />
            </div>

            <div className="w-full sm:w-[148px] shrink-0">
              <FilterSelectDropdown
                ariaLabel="Lọc theo dự án"
                value={projectFilter}
                onChange={onChangeProjectFilter}
                buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                options={[
                  { value: "ALL", label: `Mọi dự án (${projects.length})` },
                  ...projects.map((p) => ({ value: p.id, label: p.name })),
                  ...(hasNoProjectTasks || projectFilter === "__NO_PROJECT__"
                    ? [{ value: "__NO_PROJECT__", label: "Không thuộc dự án" }]
                    : []),
                ]}
              />
            </div>

            <div className="w-full sm:w-[124px] shrink-0">
              <FilterSelectDropdown
                ariaLabel="Lọc theo thời gian"
                value={periodFilter}
                onChange={(v) => onChangePeriodFilter(v as OutputsPeriodFilter)}
                buttonClassName="border-white bg-white/95 text-slate-700 hover:border-blue-300"
                options={[
                  { value: "ALL", label: "Mọi lúc" },
                  { value: "WEEK", label: "Tuần này" },
                  { value: "MONTH", label: "Tháng này" },
                  { value: "LAST_30", label: "30 ngày" },
                ]}
              />
            </div>

            {isLeader && (
              <button
                type="button"
                onClick={() => setShowMemberStrip((v) => !v)}
                title="Mở dải chọn nhanh theo nhân sự"
                aria-label="Thẻ nhân sự"
                className={`h-8 rounded-xl px-2.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition shrink-0 ${
                  showMemberStrip || onlyPendingMembers
                    ? "clay-kpi-sun text-amber-950"
                    : "clay-pill text-slate-600 hover:bg-white"
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span className="sm:hidden">Thẻ nhân sự</span>
              </button>
            )}

            <div className="inline-flex rounded-xl bg-white/85 border border-white p-0.5 gap-0.5 shrink-0 shadow-2xs">
              <button
                type="button"
                onClick={() => onChangeViewMode("CARDS")}
                title="Thẻ chi tiết"
                className={`rounded-lg px-2 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  viewMode === "CARDS"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 text-sky-600" />
                <span className="hidden 2xl:inline">Thẻ</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode("GALLERY")}
                title="Kho ấn phẩm"
                className={`rounded-lg px-2 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  viewMode === "GALLERY"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden 2xl:inline">Ảnh</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode("TABLE")}
                title="Bảng đối chiếu"
                className={`rounded-lg px-2 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                  viewMode === "TABLE"
                    ? "clay-nav-active"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <List className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden 2xl:inline">Bảng</span>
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
