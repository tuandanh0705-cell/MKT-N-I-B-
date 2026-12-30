"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  FileSpreadsheet,
  FileText,
  Film,
  Filter,
  Image as ImageIcon,
  Layers,
  Loader2,
  Printer,
  Search,
  Send,
  Sparkles,
  TrendingUp,
  User,
  X,
} from "lucide-react";
import {
  WeeklyReportsMembersTable,
  type MemberReportScoreRow,
} from "@/components/weekly-reports-members-table";
import {
  WeeklyReportsProjectsTable,
  type ProjectReportSummaryRow,
} from "@/components/weekly-reports-projects-table";
import { useToast } from "@/components/toast-provider";
import { LogPose3DIcon } from "@/components/pirate-art";
import { shiftVnWeekStart } from "@/lib/dates";
import { downloadCsv } from "@/lib/csv";
import {
  buildWorkReportChatSummary,
  COMPLETED_REPORT_STATUSES,
  computeTeamWorkloadSummary,
  formatDateVnShort,
  formatMemberNatureBreakdownLine,
  getShortProjectLabel,
  rebuildNatureGroupsFromDetailedTasks,
  REPORT_STATUS_META,
  sortMembersByWorkload,
  TASK_NATURE_META,
} from "@/lib/report-grouping";
import type { TaskType } from "@/generated/prisma/client";

type ProjectSummaryRow = ProjectReportSummaryRow;
type MemberScoreRow = MemberReportScoreRow;

const TASK_TYPE_FILTER_OPTIONS: Array<{ value: TaskType; label: string }> = [
  { value: "CONTENT_SOCIAL", label: "Viết bài Social" },
  { value: "CONTENT_ADS", label: "Content Ads" },
  { value: "CONTENT_WEB", label: "Bài Website / SEO" },
  { value: "MEDIA_IMAGE", label: "Thiết kế Ảnh" },
  { value: "MEDIA_VIDEO", label: "Quay / Dựng Video" },
  { value: "SEEDING_SUPPORT", label: "Seeding / Đăng Group" },
  { value: "ADS_CAMPAIGN", label: "Chạy Ads / Tối ưu" },
  { value: "WEB_SEO", label: "Kỹ thuật Web / SEO" },
  { value: "OTHER", label: "Việc ngoài / Sự kiện" },
];

export function WeeklyReportsView({
  initialWeekStart,
  initialWeekEnd,
  initialMonthKey,
  currentUserId,
  currentUserName,
  currentUserRole = "MEMBER",
  showFanpageTab = true,
}: {
  initialWeekStart: string;
  initialWeekEnd: string;
  initialMonthKey: string;
  currentUserId?: string;
  currentUserName?: string;
  currentUserRole?: "LEADER" | "MEMBER";
  showFanpageTab?: boolean;
}) {
  const { showToast } = useToast();

  const [viewer, setViewer] = useState<{
    id?: string;
    name?: string;
    role: "LEADER" | "MEMBER";
  }>({
    id: currentUserId,
    name: currentUserName,
    role: currentUserRole,
  });
  const isLeader = viewer.role === "LEADER";

  const [period, setPeriod] = useState<"WEEKLY" | "MONTHLY">("WEEKLY");
  const [weekStart, setWeekStart] = useState(initialWeekStart);
  const [weekEnd, setWeekEnd] = useState(initialWeekEnd);
  const [monthKey, setMonthKey] = useState(initialMonthKey);
  const [loading, setLoading] = useState(true);

  const [workWeekly, setWorkWeekly] = useState<{
    byProject: ProjectSummaryRow[];
    byMember: MemberScoreRow[];
  }>({ byProject: [], byMember: [] });
  const [workMonthly, setWorkMonthly] = useState<{
    byProject: ProjectSummaryRow[];
    byMember: MemberScoreRow[];
  }>({ byProject: [], byMember: [] });

  const [drafts, setDrafts] = useState<
    Record<string, { highlights: string; blockers: string; proposals: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [sendingLeader, setSendingLeader] = useState(false);
  const [expandedMembers, setExpandedMembers] = useState<Record<string, boolean>>({});
  const [memberDetailMode, setMemberDetailMode] = useState<"GROUPED" | "ALL">("ALL");

  // Filter & Chart states
  const [selectedProjectId, setSelectedProjectId] = useState<string>("ALL");
  const [selectedTaskType, setSelectedTaskType] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [memberChartMode, setMemberChartMode] = useState<"WORKLOAD" | "ONTIME">(
    "WORKLOAD"
  );

  // Export dropdown state
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [exportMenuOpen]);

  const applyData = useCallback(
    (data: {
      viewer?: { id?: string; name?: string; role?: "LEADER" | "MEMBER" };
      weekStart: string;
      weekEnd: string;
      workReport: {
        weekly: { byProject: ProjectSummaryRow[]; byMember: MemberScoreRow[] };
        monthly: { byProject: ProjectSummaryRow[]; byMember: MemberScoreRow[] };
      };
    }) => {
      if (data.viewer?.role) {
        setViewer({
          id: data.viewer.id,
          name: data.viewer.name,
          role: data.viewer.role,
        });
      }
      setWeekStart(data.weekStart);
      setWeekEnd(data.weekEnd);
      setWorkWeekly(data.workReport.weekly);
      setWorkMonthly(data.workReport.monthly);

      const effectiveIsLeader =
        (data.viewer?.role ?? currentUserRole) === "LEADER";
      if (!effectiveIsLeader) {
        const selfIds = new Set<string>();
        for (const m of data.workReport.weekly.byMember || []) {
          selfIds.add(m.userId);
        }
        for (const m of data.workReport.monthly.byMember || []) {
          selfIds.add(m.userId);
        }
        if (selfIds.size > 0) {
          setExpandedMembers((prev) => {
            const next = { ...prev };
            for (const id of selfIds) {
              if (!(id in next)) next[id] = true;
            }
            return next;
          });
        }
      }

      const nextDrafts: Record<
        string,
        { highlights: string; blockers: string; proposals: string }
      > = {};
      for (const r of data.workReport.weekly.byProject || []) {
        nextDrafts[r.projectId] = {
          highlights: r.note?.highlights || "",
          blockers: r.note?.blockers || "",
          proposals: r.note?.proposals || "",
        };
      }
      setDrafts(nextDrafts);
    },
    [currentUserRole]
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/reports/overview?scope=work&weekStart=${encodeURIComponent(
            weekStart
          )}&month=${encodeURIComponent(monthKey)}`,
          { signal: controller.signal }
        );
        const data = res.ok ? await res.json() : null;
        if (active && data) applyData(data);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [weekStart, monthKey, applyData]);

  function updateDraft(
    projectId: string,
    field: "highlights" | "blockers" | "proposals",
    value: string
  ) {
    setDrafts((prev) => ({
      ...prev,
      [projectId]: {
        ...(prev[projectId] || { highlights: "", blockers: "", proposals: "" }),
        [field]: value,
      },
    }));
  }

  async function saveNote(projectId: string) {
    const d = drafts[projectId] || { highlights: "", blockers: "", proposals: "" };
    setSavingId(projectId);
    setSavedId(null);
    try {
      const res = await fetch("/api/reports/weekly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, weekStart, ...d }),
      });
      if (res.ok) {
        setSavedId(projectId);
        showToast("Đã lưu ghi chú báo cáo tuần.");
      } else {
        showToast("Không lưu được ghi chú.", "error");
      }
    } finally {
      setSavingId(null);
    }
  }

  const activeWorkData = period === "WEEKLY" ? workWeekly : workMonthly;
  const periodLabelVn =
    period === "WEEKLY"
      ? `${formatDateVnShort(weekStart)} → ${formatDateVnShort(weekEnd)}`
      : `Tháng ${monthKey.split("-").reverse().join("/")}`;

  const hasActiveFilters =
    selectedProjectId !== "ALL" ||
    selectedTaskType !== "ALL" ||
    searchQuery.trim().length > 0;

  const hasNoProjectTasks = useMemo(() => {
    return activeWorkData.byMember.some((m) =>
      (m.detailedTasks ?? []).some((t) => t.projectName === "Không thuộc dự án")
    );
  }, [activeWorkData.byMember]);

  // Filtered members & projects synced across KPI strip, charts, table & exports
  const filteredMembers = useMemo<MemberScoreRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const mapped = activeWorkData.byMember
      .map((m) => {
        if (!hasActiveFilters) return m;
        const allTasks = m.detailedTasks ?? [];
        const nameMatches = q ? m.name.toLowerCase().includes(q) : false;

        const filteredTasks = allTasks.filter((t) => {
          if (selectedProjectId !== "ALL") {
            if (selectedProjectId === "__NO_PROJECT__") {
              if (t.projectName !== "Không thuộc dự án") return false;
            } else if (t.projectId !== selectedProjectId) {
              return false;
            }
          }
          if (selectedTaskType !== "ALL" && t.taskType !== selectedTaskType) {
            return false;
          }
          if (q && !nameMatches) {
            const hay =
              `${t.title} ${t.code} ${t.projectName} ${t.natureLabel}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const doneTasks = filteredTasks.filter((t) =>
          COMPLETED_REPORT_STATUSES.has(t.status)
        );
        const assignedQuantity = filteredTasks.reduce(
          (s, t) => s + t.quantity,
          0
        );
        const completedQuantity = filteredTasks.reduce(
          (s, t) => s + t.completedQuantity,
          0
        );
        const onTimeCount = doneTasks.filter((t) => !t.wasLate).length;
        const lateCount = filteredTasks.filter((t) => t.wasLate).length;
        const revisionTotal = filteredTasks.reduce(
          (s, t) => s + (t.revisionCount ?? 0),
          0
        );

        return {
          ...m,
          assignedCount: filteredTasks.length,
          completedCount: doneTasks.length,
          activeCount: filteredTasks.length - doneTasks.length,
          onTimeCount,
          lateCount,
          onTimeRate:
            doneTasks.length > 0
              ? Math.round((onTimeCount / doneTasks.length) * 100)
              : 100,
          totalQuantity: completedQuantity,
          assignedQuantity,
          completedQuantity,
          natureGroups: rebuildNatureGroupsFromDetailedTasks(filteredTasks),
          detailedTasks: filteredTasks,
          revisionTotal,
        };
      })
      .filter((m) => {
        if (!q) return true;
        return m.name.toLowerCase().includes(q) || m.assignedCount > 0;
      });

    return sortMembersByWorkload(mapped);
  }, [
    activeWorkData.byMember,
    hasActiveFilters,
    selectedProjectId,
    selectedTaskType,
    searchQuery,
  ]);

  const filteredProjects = useMemo(() => {
    if (selectedProjectId === "ALL") return activeWorkData.byProject;
    return activeWorkData.byProject.filter(
      (p) => p.projectId === selectedProjectId
    );
  }, [activeWorkData.byProject, selectedProjectId]);

  const teamSummary = useMemo(
    () => computeTeamWorkloadSummary(filteredMembers),
    [filteredMembers]
  );

  const maxMemberQty = useMemo(() => {
    return Math.max(
      1,
      ...filteredMembers.map((m) => m.assignedQuantity ?? m.totalQuantity ?? 0)
    );
  }, [filteredMembers]);

  const activeFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedProjectId !== "ALL") {
      if (selectedProjectId === "__NO_PROJECT__") {
        parts.push("Không thuộc dự án");
      } else {
        const p = activeWorkData.byProject.find(
          (x) => x.projectId === selectedProjectId
        );
        if (p) parts.push(`Dự án: ${p.name}`);
      }
    }
    if (selectedTaskType !== "ALL") {
      const meta = TASK_NATURE_META[selectedTaskType as TaskType];
      if (meta) parts.push(`Tính chất: ${meta.label}`);
    }
    if (searchQuery.trim()) {
      parts.push(`Từ khóa: "${searchQuery.trim()}"`);
    }
    return parts.join(" • ");
  }, [
    activeWorkData.byProject,
    selectedProjectId,
    selectedTaskType,
    searchQuery,
  ]);

  async function handleSendToLeader() {
    setSendingLeader(true);
    try {
      const summaryText =
        !isLeader && filteredMembers.length === 1
          ? `Cá nhân (${filteredMembers[0].name}) • Hoàn thành ${teamSummary.doneTasks}/${teamSummary.totalTasks} đầu việc • Tỷ lệ đúng hạn ${teamSummary.onTimeRate ?? 100}%.`
          : `${teamSummary.totalMembers} thành viên • Hoàn thành ${teamSummary.doneTasks}/${teamSummary.totalTasks} đầu việc (${teamSummary.completionRate}%) • Đúng hạn ${teamSummary.onTimeRate ?? 100}%.`;

      const res = await fetch("/api/reports/weekly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_TO_LEADER",
          period,
          periodLabel: periodLabelVn,
          summaryText,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("Đã gửi Báo cáo Công việc & thông báo Push tới Leader!");
      } else {
        showToast(data.error || "Không gửi được báo cáo.", "error");
      }
    } finally {
      setSendingLeader(false);
    }
  }

  async function handleExportExcel() {
    setExportMenuOpen(false);
    setExportingExcel(true);
    try {
      const params = new URLSearchParams({
        period,
        weekStart,
        month: monthKey,
      });
      if (selectedProjectId !== "ALL") {
        params.set("projectId", selectedProjectId);
      }
      if (selectedTaskType !== "ALL") {
        params.set("taskType", selectedTaskType);
      }
      const res = await fetch(`/api/reports/export-excel?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "Không thể xuất file Excel.");
      }
      const blob = await res.blob();
      const suffix =
        period === "WEEKLY" ? `tuan-${weekStart}` : `thang-${monthKey}`;
      const filename = `bao-cao-cong-viec-${suffix}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Đã tải file Excel 3 Sheet (.xlsx) kèm link bài & tổng hợp!");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Xuất Excel thất bại.",
        "error"
      );
    } finally {
      setExportingExcel(false);
    }
  }

  async function handleCopySummary() {
    setExportMenuOpen(false);
    const text = buildWorkReportChatSummary({
      period,
      periodLabel: periodLabelVn,
      filterLabel: activeFilterLabel || undefined,
      members: filteredMembers,
      projects: filteredProjects,
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopiedSummary(true);
    showToast("Đã copy bản tóm tắt báo cáo — dán thẳng vào Zalo / Chat!");
    setTimeout(() => setCopiedSummary(false), 2400);
  }

  function handlePrintPdf() {
    setExportMenuOpen(false);
    setTimeout(() => window.print(), 80);
  }

  function handleExportCsv() {
    setExportMenuOpen(false);
    const label = period === "WEEKLY" ? `tuan-${weekStart}` : `thang-${monthKey}`;
    const rows: Array<Array<string | number>> = [];
    for (const m of filteredMembers) {
      const tasks = m.detailedTasks ?? [];
      if (tasks.length === 0) {
        rows.push([
          m.name,
          "—",
          "Chưa có công việc",
          "—",
          "—",
          0,
          0,
          "—",
          "Chưa có việc",
          "—",
          "—",
        ]);
        continue;
      }
      for (const t of tasks) {
        const statusLabel = REPORT_STATUS_META[t.status]?.label || t.status;
        rows.push([
          m.name,
          t.projectName,
          t.natureLabel,
          t.code,
          t.title,
          t.quantity,
          t.completedQuantity,
          t.unit,
          t.wasLate ? `${statusLabel} (Trễ)` : statusLabel,
          formatDateVnShort(t.dueDateStr || t.dateStr),
          t.outputLink || "—",
        ]);
      }
    }
    downloadCsv(
      `bao-cao-cong-viec-${label}.csv`,
      [
        "Thành viên",
        "Dự án",
        "Tính chất",
        "Mã",
        "Tên đầu việc",
        "SL giao",
        "Đã xong",
        "Đơn vị",
        "Trạng thái",
        "Deadline / Ngày",
        "Link bài / Sản phẩm",
      ],
      rows
    );
    showToast("Đã xuất file CSV chi tiết (có trạng thái, deadline & link SP)!");
  }

  return (
    <div className="space-y-5">
      {/* Executive Print-Only Header Banner (chỉ hiện khi In / Xuất PDF A4) */}
      <div className="hidden print:block rounded-2xl border-2 border-blue-900 bg-blue-950 text-white px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-blue-200 font-bold">
              Meta Ecom Marketing Hub • Báo cáo quản trị
            </div>
            <h1 className="text-lg font-black mt-0.5">
              {period === "WEEKLY"
                ? `BÁO CÁO KHỐI LƯỢNG CÔNG VIỆC TUẦN — ${periodLabelVn}`
                : `BÁO CÁO KHỐI LƯỢNG CÔNG VIỆC THÁNG — ${periodLabelVn}`}
            </h1>
            {activeFilterLabel && (
              <div className="text-xs text-blue-200 mt-1">
                Bộ lọc đang áp dụng: {activeFilterLabel}
              </div>
            )}
          </div>
          <div className="text-right text-xs text-blue-100">
            <div className="font-bold">
              Nhân sự: {teamSummary.totalMembers} thành viên
            </div>
            <div>
              Tiến độ: {teamSummary.doneTasks}/{teamSummary.totalTasks} việc (
              {teamSummary.completionRate}%)
            </div>
          </div>
        </div>
      </div>

      {showFanpageTab && (
        <div className="inline-flex items-center rounded-2xl bg-[#EEF4FC] p-1.5 gap-1 shadow-[inset_0_2px_4px_rgba(15,23,42,0.05)] print:hidden">
          <span className="inline-flex items-center gap-1.5 rounded-xl clay-nav-active px-3.5 py-1.5 text-xs font-extrabold">
            <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
            Báo Cáo Công Việc
          </span>
          <Link
            href="/fanpage-reports"
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 transition"
          >
            <TrendingUp className="w-3.5 h-3.5 text-blue-500" />
            Dữ Liệu Fanpage
          </Link>
        </div>
      )}

      {/* Hero Header Card */}
      <div className="clay-hero rounded-[28px] p-5 sm:p-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-12 h-12 rounded-2xl bg-white/80 border border-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(37,99,235,0.2)]">
              <LogPose3DIcon className="w-10 h-10" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-black text-slate-900 whitespace-nowrap">
                  {isLeader
                    ? "Báo Cáo Công Việc Team"
                    : "Báo Cáo Công Việc Của Tôi"}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold border bg-white/90 shadow-2xs ${
                    isLeader
                      ? "border-amber-200 text-amber-900"
                      : "border-sky-200 text-sky-800"
                  }`}
                >
                  {isLeader ? (
                    <>
                      <Crown className="w-3 h-3 text-amber-500" />
                      {activeWorkData.byMember.length} thành viên team
                    </>
                  ) : (
                    <>
                      <User className="w-3 h-3 text-sky-600" />
                      {viewer.name || activeWorkData.byMember[0]?.name || "Cá nhân"}
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                {isLeader
                  ? "Tổng quan sản lượng theo đơn vị, so sánh tải công việc từng thành viên và xuất Excel 3 Sheet / PDF A4 / Copy tóm tắt."
                  : "Theo dõi khối lượng sản phẩm, tiến độ hoàn thành, KPI ngày và xuất báo cáo công việc của bạn."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/outputs"
              className="clay-pill rounded-2xl hover:bg-amber-50/70 text-amber-950 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 transition hover:-translate-y-0.5"
            >
              Kiểm tra Output
            </Link>
            <button
              type="button"
              disabled={sendingLeader || loading}
              onClick={handleSendToLeader}
              className="clay-btn-ocean rounded-2xl disabled:opacity-60 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingLeader
                ? "Đang gửi..."
                : `Gửi Báo Cáo ${period === "WEEKLY" ? "Tuần" : "Tháng"}`}
            </button>

            {/* Quick Copy Summary Button */}
            <button
              type="button"
              disabled={loading}
              data-testid="report-copy-summary-btn"
              onClick={handleCopySummary}
              className="clay-pill rounded-2xl hover:bg-sky-50 text-slate-800 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition hover:-translate-y-0.5 disabled:opacity-50"
              title="Copy bản tóm tắt gọn gàng gửi Zalo / Chat nhóm"
            >
              {copiedSummary ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Đã copy</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-blue-600" />
                  Copy tóm tắt
                </>
              )}
            </button>

            {/* Unified Export Dropdown Menu */}
            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                disabled={loading || exportingExcel}
                data-testid="report-export-menu-btn"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="clay-kpi-mint rounded-2xl hover:brightness-[0.98] text-emerald-950 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition hover:-translate-y-0.5 disabled:opacity-60"
              >
                {exportingExcel ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                )}
                {exportingExcel ? "Đang tạo Excel..." : "Xuất báo cáo"}
                <ChevronDown className="w-3.5 h-3.5 text-emerald-800" />
              </button>

              {exportMenuOpen && (
                <div
                  data-testid="report-export-dropdown"
                  className="absolute right-0 mt-2 w-80 rounded-2xl clay-popover p-1.5 z-40 space-y-0.5"
                >
                  <button
                    type="button"
                    data-testid="report-export-excel-btn"
                    onClick={handleExportExcel}
                    className="w-full text-left rounded-xl px-3 py-2.5 hover:bg-emerald-50 transition flex items-start gap-2.5 cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                      <FileSpreadsheet className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-slate-900">
                          Xuất Excel tổng hợp (.xlsx)
                        </span>
                        <span className="rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[9.5px] font-bold whitespace-nowrap shrink-0">
                          3 Sheet
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        Định dạng đẹp sẵn, tổng hợp khối lượng, gom theo nhân sự + link bài/SP bấm mở ngay.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="report-export-copy-btn"
                    onClick={handleCopySummary}
                    className="w-full text-left rounded-xl px-3 py-2.5 hover:bg-sky-50 transition flex items-start gap-2.5 cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Copy className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">
                        Copy tóm tắt gửi Chat / Zalo
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        1 chạm copy báo cáo ngắn gọn đầy đủ số liệu từng người &amp; dự án.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="report-export-pdf-btn"
                    onClick={handlePrintPdf}
                    className="w-full text-left rounded-xl px-3 py-2.5 hover:bg-amber-50 transition flex items-start gap-2.5 cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                      <Printer className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">
                        In / Xuất PDF (Khổ A4 ngang)
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        Bản in quản trị chuẩn A4, giữ màu biểu đồ &amp; ẩn menu điều hướng.
                      </p>
                    </div>
                  </button>

                  <div className="border-t border-slate-100 my-1" />

                  <button
                    type="button"
                    data-testid="report-export-csv-btn"
                    onClick={handleExportCsv}
                    className="w-full text-left rounded-xl px-3 py-2 hover:bg-slate-50 transition flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-xs font-bold text-slate-600">
                      Xuất CSV chi tiết (.csv)
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Period & Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-2xl bg-white/85 border border-white p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setPeriod("WEEKLY")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                  period === "WEEKLY"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tổng kết Tuần
              </button>
              <button
                type="button"
                onClick={() => setPeriod("MONTHLY")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                  period === "MONTHLY"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tổng kết Tháng
              </button>
            </div>

            {period === "WEEKLY" ? (
              <div className="inline-flex items-center gap-1 rounded-2xl clay-pill px-2 py-1 text-xs font-extrabold text-slate-800">
                <button
                  type="button"
                  onClick={() => setWeekStart((w) => shiftVnWeekStart(w, -1))}
                  className="p-1 hover:bg-blue-50 rounded-xl cursor-pointer"
                  title="Tuần trước"
                >
                  <ChevronLeft className="w-4 h-4 text-blue-600" />
                </button>
                <span className="px-2 tabular-nums">{periodLabelVn}</span>
                <button
                  type="button"
                  onClick={() => setWeekStart((w) => shiftVnWeekStart(w, 1))}
                  className="p-1 hover:bg-blue-50 rounded-xl cursor-pointer"
                  title="Tuần sau"
                >
                  <ChevronRight className="w-4 h-4 text-blue-600" />
                </button>
              </div>
            ) : (
              <input
                type="month"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                className="rounded-2xl clay-pill px-3 py-1.5 text-xs font-extrabold text-slate-800"
              />
            )}
          </div>

          {/* Inline Filters: Project, Task Nature, Search */}
          <div
            data-testid="report-filter-bar"
            className="flex flex-wrap items-center gap-2"
          >
            <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white/90 border border-white px-2.5 py-1.5 shadow-2xs">
              <Filter className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <select
                aria-label="Lọc theo dự án"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer max-w-[170px]"
              >
                <option value="ALL">Tất cả dự án</option>
                {activeWorkData.byProject
                  .filter((p) => p.projectId !== "__NO_PROJECT__")
                  .map((p) => (
                    <option key={p.projectId} value={p.projectId}>
                      {p.name}
                    </option>
                  ))}
                {(hasNoProjectTasks ||
                  activeWorkData.byProject.some(
                    (p) => p.projectId === "__NO_PROJECT__"
                  )) && (
                  <option value="__NO_PROJECT__">
                    Không thuộc dự án (Việc ngoài)
                  </option>
                )}
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white/90 border border-white px-2.5 py-1.5 shadow-2xs">
              <Layers className="w-3.5 h-3.5 text-violet-500 shrink-0" />
              <select
                aria-label="Lọc theo tính chất công việc"
                value={selectedTaskType}
                onChange={(e) => setSelectedTaskType(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer max-w-[160px]"
              >
                <option value="ALL">Tất cả tính chất</option>
                {TASK_TYPE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm thành viên / đầu việc..."
                className="rounded-2xl bg-white/90 border border-white pl-8 pr-3 py-1.5 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-300 shadow-2xs w-44 sm:w-52"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProjectId("ALL");
                  setSelectedTaskType("ALL");
                  setSearchQuery("");
                }}
                className="inline-flex items-center gap-1 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 text-xs font-bold cursor-pointer transition"
              >
                <X className="w-3.5 h-3.5" />
                Xóa lọc
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="clay-card rounded-[26px] py-14 text-center text-sm text-slate-400">
          Đang tổng hợp báo cáo công việc...
        </div>
      ) : (
        <div className="space-y-5">
          {/* 5-Card Team Total Production KPI Strip */}
          <div
            data-testid="report-team-kpi-strip"
            className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 report-print-avoid-break"
          >
            {/* Card 1: Bài viết */}
            <div className="clay-kpi-sky rounded-[22px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-sky-900/75">
                  Bài viết
                </span>
                <span className="w-7 h-7 rounded-xl bg-white/85 text-blue-600 flex items-center justify-center shadow-2xs">
                  <FileText className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <div className="font-display text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                  {teamSummary.buckets.posts.doneQty}
                  <span className="text-sm font-bold text-slate-500">
                    /{teamSummary.buckets.posts.totalQty} bài
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-sky-900/70 mt-0.5">
                  {teamSummary.buckets.posts.taskCount} đầu việc
                </div>
              </div>
            </div>

            {/* Card 2: Ảnh thiết kế */}
            <div className="clay-kpi-peach rounded-[22px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-rose-900/75">
                  Ảnh thiết kế
                </span>
                <span className="w-7 h-7 rounded-xl bg-white/85 text-rose-600 flex items-center justify-center shadow-2xs">
                  <ImageIcon className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <div className="font-display text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                  {teamSummary.buckets.images.doneQty}
                  <span className="text-sm font-bold text-slate-500">
                    /{teamSummary.buckets.images.totalQty} ảnh
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-rose-900/70 mt-0.5">
                  {teamSummary.buckets.images.taskCount} brief ảnh
                </div>
              </div>
            </div>

            {/* Card 3: Video */}
            <div className="clay-kpi-sun rounded-[22px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-amber-950/75">
                  Video
                </span>
                <span className="w-7 h-7 rounded-xl bg-white/85 text-amber-600 flex items-center justify-center shadow-2xs">
                  <Film className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <div className="font-display text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                  {teamSummary.buckets.videos.doneQty}
                  <span className="text-sm font-bold text-slate-500">
                    /{teamSummary.buckets.videos.totalQty} video
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-amber-950/70 mt-0.5">
                  {teamSummary.buckets.videos.taskCount} brief quay/dựng
                </div>
              </div>
            </div>

            {/* Card 4: Việc khác / Seeding */}
            <div className="clay-kpi-lavender rounded-[22px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-violet-950/75">
                  Seeding / Khác
                </span>
                <span className="w-7 h-7 rounded-xl bg-white/85 text-violet-600 flex items-center justify-center shadow-2xs">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <div className="font-display text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                  {teamSummary.buckets.others.doneQty}
                  <span className="text-sm font-bold text-slate-500">
                    /{teamSummary.buckets.others.totalQty} việc
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-violet-950/70 mt-0.5">
                  {teamSummary.buckets.others.taskCount} đầu việc
                </div>
              </div>
            </div>

            {/* Card 5: Hiệu suất chung */}
            <div className="clay-kpi-mint rounded-[22px] p-4 flex flex-col justify-between gap-2 col-span-2 md:col-span-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-950/75">
                  Hiệu suất Team
                </span>
                <span className="rounded-full bg-white/90 text-emerald-800 px-2 py-0.5 text-[10px] font-black">
                  {teamSummary.doneTasks}/{teamSummary.totalTasks} việc
                </span>
              </div>
              <div>
                <div className="font-display text-xl sm:text-2xl font-black text-emerald-900 tabular-nums">
                  {teamSummary.quantityRate}%
                  <span className="text-xs font-bold text-emerald-800/75 ml-1.5">
                    hoàn thành
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-900/75 mt-0.5">
                  <span>
                    Đúng hạn:{" "}
                    {teamSummary.onTimeRate !== null
                      ? `${teamSummary.onTimeRate}%`
                      : "—"}
                  </span>
                  {teamSummary.lateCount > 0 && (
                    <span className="text-rose-700">
                      • Trễ {teamSummary.lateCount}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2-Column Visual Charts: Project Progress & Member Workload Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 report-print-avoid-break">
            {/* LEFT: Project KPI Chart */}
            <div className="clay-card rounded-[26px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </span>
                  <h2 className="font-display text-sm sm:text-base font-black text-slate-900">
                    Biểu Đồ Tiến Độ KPI Theo Dự Án
                  </h2>
                </div>
                <span className="text-[11px] font-bold text-slate-500">
                  Sản lượng / KPI
                </span>
              </div>

              {filteredProjects.length > 0 && (
                <div className="rounded-[20px] bg-[#F7FAFF] border border-blue-100/80 px-3 pt-4 pb-3">
                  <div className="flex items-end justify-around gap-2 h-28">
                    {filteredProjects.slice(0, 7).map((p, idx) => {
                      const targetSum =
                        p.targets.social +
                        p.targets.ads +
                        p.targets.image +
                        p.targets.video;
                      const actualSum =
                        p.actuals.socialDone +
                        p.actuals.adsDone +
                        p.actuals.imageDone +
                        p.actuals.videoDone;
                      const totalQty =
                        p.actuals.totalQuantity ??
                        (p.actuals.socialTotal ?? p.actuals.socialDone) +
                          (p.actuals.adsTotal ?? p.actuals.adsDone) +
                          (p.actuals.imageTotal ?? p.actuals.imageDone) +
                          (p.actuals.videoTotal ?? p.actuals.videoDone) +
                          (p.actuals.otherTotal ?? 0);
                      const doneQty =
                        p.actuals.doneQuantity ??
                        actualSum + (p.actuals.otherDone ?? 0);
                      const pct =
                        targetSum > 0
                          ? Math.min(
                              100,
                              Math.round((actualSum / targetSum) * 100)
                            )
                          : totalQty > 0
                            ? Math.round((doneQty / totalQty) * 100)
                            : p.actuals.totalTasks > 0
                              ? Math.round(
                                  (p.actuals.doneTasks / p.actuals.totalTasks) *
                                    100
                                )
                              : 0;
                      const clayGradients = [
                        "from-sky-400 to-blue-500",
                        "from-rose-300 to-rose-500",
                        "from-amber-300 to-amber-500",
                        "from-emerald-300 to-emerald-500",
                        "from-violet-400 to-purple-500",
                        "from-cyan-400 to-sky-500",
                        "from-orange-300 to-orange-500",
                      ];
                      const shortName = getShortProjectLabel(p.name);
                      return (
                        <div
                          key={p.projectId}
                          className="flex-1 max-w-[74px] h-full flex flex-col items-center justify-end gap-1"
                          title={`${p.name}: ${pct}%`}
                        >
                          <span className="text-[10px] font-black text-slate-600 tabular-nums">
                            {pct}%
                          </span>
                          <div className="w-6 sm:w-7 flex-1 rounded-full clay-bar-track p-0.5 flex items-end overflow-hidden">
                            <div
                              className={`w-full rounded-full clay-bar-fill bg-gradient-to-b ${
                                clayGradients[idx % clayGradients.length]
                              } transition-all duration-500`}
                              style={{ height: `${Math.max(pct, 12)}%` }}
                            />
                          </div>
                          <span className="text-[9.5px] font-extrabold text-slate-600 truncate max-w-full text-center">
                            {shortName}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {filteredProjects.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    Không có dự án trong phạm vi lọc này.
                  </div>
                ) : (
                  filteredProjects.map((p) => {
                    const targetSum =
                      p.targets.social +
                      p.targets.ads +
                      p.targets.image +
                      p.targets.video;
                    const actualSum =
                      p.actuals.socialDone +
                      p.actuals.adsDone +
                      p.actuals.imageDone +
                      p.actuals.videoDone;
                    const totalQty =
                      p.actuals.totalQuantity ??
                      (p.actuals.socialTotal ?? p.actuals.socialDone) +
                        (p.actuals.adsTotal ?? p.actuals.adsDone) +
                        (p.actuals.imageTotal ?? p.actuals.imageDone) +
                        (p.actuals.videoTotal ?? p.actuals.videoDone) +
                        (p.actuals.otherTotal ?? 0);
                    const doneQty =
                      p.actuals.doneQuantity ??
                      actualSum + (p.actuals.otherDone ?? 0);
                    const pct =
                      targetSum > 0
                        ? Math.min(
                            100,
                            Math.round((actualSum / targetSum) * 100)
                          )
                        : totalQty > 0
                          ? Math.round((doneQty / totalQty) * 100)
                          : p.actuals.totalTasks > 0
                            ? Math.round(
                                (p.actuals.doneTasks / p.actuals.totalTasks) *
                                  100
                              )
                            : 0;
                    const socialDen = p.targets.social || p.actuals.socialTotal || 0;
                    const adsDen = p.targets.ads || p.actuals.adsTotal || 0;
                    const imgDen = p.targets.image || p.actuals.imageTotal || 0;
                    const vidDen = p.targets.video || p.actuals.videoTotal || 0;
                    const otherDen = p.actuals.otherTotal || 0;
                    return (
                      <div key={p.projectId} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-800 truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-blue-100"
                              style={{ backgroundColor: p.color }}
                            />
                            {p.name}
                          </span>
                          <span className="font-extrabold text-slate-700 shrink-0 tabular-nums">
                            {targetSum > 0
                              ? `${actualSum} / ${targetSum} sp (${pct}%)`
                              : `${doneQty} / ${totalQty} SL (${pct}%)`}
                          </span>
                        </div>
                        <div className="h-3 w-full rounded-full clay-bar-track overflow-hidden flex p-0.5">
                          <div
                            className="h-full rounded-full clay-bar-fill transition-all duration-300"
                            style={{
                              width: `${Math.max(
                                doneQty > 0 || p.actuals.doneTasks > 0 ? 6 : 0,
                                pct
                              )}%`,
                              backgroundColor: p.color || "#3b82f6",
                            }}
                          />
                        </div>
                        <div className="flex flex-wrap gap-3 text-[10px] font-medium text-slate-500">
                          {socialDen > 0 && (
                            <span>
                              Social: {p.actuals.socialDone}/{socialDen}
                            </span>
                          )}
                          {adsDen > 0 && (
                            <span>
                              Ads: {p.actuals.adsDone}/{adsDen}
                            </span>
                          )}
                          {imgDen > 0 && (
                            <span>
                              Ảnh: {p.actuals.imageDone}/{imgDen}
                            </span>
                          )}
                          {vidDen > 0 && (
                            <span>
                              Video: {p.actuals.videoDone}/{vidDen}
                            </span>
                          )}
                          {otherDen > 0 && (
                            <span>
                              Khác: {p.actuals.otherDone ?? 0}/{otherDen}
                            </span>
                          )}
                          {socialDen === 0 &&
                            adsDen === 0 &&
                            imgDen === 0 &&
                            vidDen === 0 &&
                            otherDen === 0 && <span>Chưa có đầu việc kỳ này</span>}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT: Member Workload Comparison Chart (with Workload / On-Time Toggle) */}
            <div
              data-testid="member-workload-chart"
              className="clay-card rounded-[26px] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white clay-squircle flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-black text-slate-900 truncate">
                      {isLeader
                        ? memberChartMode === "WORKLOAD"
                          ? "So Sánh Khối Lượng Team"
                          : "Tỷ Lệ Đúng Hạn Thành Viên"
                        : "Khối Lượng & Hiệu Suất Của Tôi"}
                    </h2>
                    {memberChartMode === "WORKLOAD" && (
                      <div className="flex items-center gap-3 text-[10px] font-bold text-slate-500 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                          Đã xong
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-300 inline-block" />
                          Đang chạy / Chờ duyệt
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="inline-flex rounded-xl bg-slate-100 p-0.5 print:hidden">
                  <button
                    type="button"
                    data-testid="chart-mode-workload-btn"
                    onClick={() => setMemberChartMode("WORKLOAD")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition ${
                      memberChartMode === "WORKLOAD"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Khối lượng
                  </button>
                  <button
                    type="button"
                    data-testid="chart-mode-ontime-btn"
                    onClick={() => setMemberChartMode("ONTIME")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition ${
                      memberChartMode === "ONTIME"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    % Đúng hạn
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {filteredMembers.map((m) => {
                  const hasTasks = m.assignedCount > 0;
                  const hasCompleted = m.completedCount > 0;
                  const assignedQty = m.assignedQuantity ?? m.totalQuantity;
                  const completedQty = m.completedQuantity ?? m.totalQuantity;
                  const remainingQty = Math.max(0, assignedQty - completedQty);
                  const pctDone =
                    assignedQty > 0
                      ? Math.round((completedQty / assignedQty) * 100)
                      : 0;

                  const totalBarPct = hasTasks
                    ? Math.max(8, Math.round((assignedQty / maxMemberQty) * 100))
                    : 0;
                  const doneSegmentPct =
                    assignedQty > 0
                      ? Math.round((completedQty / assignedQty) * 100)
                      : 0;

                  const displayRate = hasCompleted
                    ? `${m.onTimeRate}%`
                    : hasTasks
                      ? "Chưa xong"
                      : "—";
                  const onTimeBarWidth = hasCompleted
                    ? Math.max(6, m.onTimeRate)
                    : 0;

                  return (
                    <div key={m.userId} className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-extrabold truncate ${
                            hasTasks ? "text-slate-800" : "text-slate-400"
                          }`}
                        >
                          {m.name}{" "}
                          <span className="font-semibold text-slate-400">
                            {hasTasks
                              ? `(${formatMemberNatureBreakdownLine(m.natureGroups)})`
                              : "(Chưa có việc)"}
                          </span>
                        </span>

                        {memberChartMode === "WORKLOAD" ? (
                          <span
                            className={`font-black shrink-0 tabular-nums ${
                              !hasTasks
                                ? "text-slate-400 font-semibold"
                                : pctDone >= 80
                                  ? "text-emerald-600"
                                  : pctDone >= 50
                                    ? "text-amber-600"
                                    : "text-blue-700"
                            }`}
                          >
                            {hasTasks
                              ? `${completedQty}/${assignedQty} (${pctDone}%)`
                              : "0"}
                          </span>
                        ) : (
                          <span
                            className={`font-black shrink-0 tabular-nums ${
                              !hasCompleted
                                ? "text-slate-400 font-semibold"
                                : m.onTimeRate >= 85
                                  ? "text-emerald-600"
                                  : m.onTimeRate >= 60
                                    ? "text-amber-600"
                                    : "text-rose-600"
                            }`}
                          >
                            {displayRate}
                          </span>
                        )}
                      </div>

                      {memberChartMode === "WORKLOAD" ? (
                        <div className="h-3.5 w-full rounded-full clay-bar-track overflow-hidden p-0.5">
                          {hasTasks && (
                            <div
                              className="h-full rounded-full overflow-hidden flex transition-all duration-300"
                              style={{ width: `${totalBarPct}%` }}
                              title={`${m.name}: Đã xong ${completedQty}, Còn lại ${remainingQty}`}
                            >
                              {completedQty > 0 && (
                                <div
                                  className="h-full bg-gradient-to-r from-emerald-400 to-teal-500"
                                  style={{ width: `${doneSegmentPct}%` }}
                                />
                              )}
                              {remainingQty > 0 && (
                                <div
                                  className="h-full bg-gradient-to-r from-sky-200 to-sky-300"
                                  style={{
                                    width: `${100 - doneSegmentPct}%`,
                                  }}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="h-3.5 w-full rounded-full clay-bar-track overflow-hidden p-0.5">
                          <div
                            className={`h-full rounded-full clay-bar-fill transition-all duration-300 ${
                              !hasCompleted
                                ? "bg-slate-200"
                                : m.onTimeRate >= 85
                                  ? "bg-gradient-to-r from-emerald-400 to-teal-500"
                                  : m.onTimeRate >= 60
                                    ? "bg-gradient-to-r from-amber-400 to-orange-500"
                                    : "bg-gradient-to-r from-rose-400 to-red-500"
                            }`}
                            style={{ width: `${onTimeBarWidth}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <WeeklyReportsMembersTable
            isLeader={isLeader}
            period={period}
            weekStart={weekStart}
            weekEnd={weekEnd}
            monthKey={monthKey}
            members={filteredMembers}
            expandedMembers={expandedMembers}
            memberDetailMode={memberDetailMode}
            onChangeDetailMode={setMemberDetailMode}
            onToggleMember={(userId) =>
              setExpandedMembers((prev) => ({
                ...prev,
                [userId]: !prev[userId],
              }))
            }
            onToggleAllMembers={() => {
              const hasAnyOpen = filteredMembers.some(
                (m) => expandedMembers[m.userId]
              );
              if (hasAnyOpen) {
                setExpandedMembers({});
              } else {
                const next: Record<string, boolean> = {};
                for (const m of filteredMembers) {
                  if (m.assignedCount > 0) next[m.userId] = true;
                }
                setExpandedMembers(next);
              }
            }}
          />

          <WeeklyReportsProjectsTable
            period={period}
            weekStart={weekStart}
            weekEnd={weekEnd}
            monthKey={monthKey}
            projects={filteredProjects}
            weeklyProjects={workWeekly.byProject}
            drafts={drafts}
            savingId={savingId}
            savedId={savedId}
            onUpdateDraft={updateDraft}
            onSaveNote={saveNote}
          />
        </div>
      )}
    </div>
  );
}
