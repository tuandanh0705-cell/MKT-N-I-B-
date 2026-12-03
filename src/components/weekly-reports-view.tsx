"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  Crown,
  Send,
  TrendingUp,
  User,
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

type ProjectSummaryRow = ProjectReportSummaryRow;
type MemberScoreRow = MemberReportScoreRow;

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
  const [memberDetailMode, setMemberDetailMode] = useState<"GROUPED" | "ALL">(
    "GROUPED"
  );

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

  async function handleSendToLeader() {
    setSendingLeader(true);
    try {
      const periodLabel =
        period === "WEEKLY" ? `${weekStart} → ${weekEnd}` : `Tháng ${monthKey}`;
      const totalAssigned = activeWorkData.byMember.reduce(
        (s, m) => s + m.assignedCount,
        0
      );
      const totalDone = activeWorkData.byMember.reduce(
        (s, m) => s + m.completedCount,
        0
      );
      const avgOnTime =
        activeWorkData.byMember.length > 0
          ? Math.round(
              activeWorkData.byMember.reduce((s, m) => s + m.onTimeRate, 0) /
                activeWorkData.byMember.length
            )
          : 100;
      const summaryText =
        !isLeader && activeWorkData.byMember.length === 1
          ? `Cá nhân (${activeWorkData.byMember[0].name}) • Hoàn thành ${totalDone}/${totalAssigned} đầu việc • Tỷ lệ đúng hạn ${avgOnTime}%.`
          : `${activeWorkData.byMember.length} thành viên • Hoàn thành ${totalDone}/${totalAssigned} đầu việc • Tỷ lệ đúng hạn TB ${avgOnTime}%.`;

      const res = await fetch("/api/reports/weekly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_TO_LEADER",
          period,
          periodLabel,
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

  function handleExportCsv() {
    const label = period === "WEEKLY" ? `tuan-${weekStart}` : `thang-${monthKey}`;
    const rows: Array<Array<string | number>> = [];
    for (const m of activeWorkData.byMember) {
      const groups = m.natureGroups ?? [];
      if (groups.length === 0) {
        rows.push([
          m.name,
          "Chưa có công việc",
          "—",
          0,
          0,
          0,
          "—",
          "—",
        ]);
        continue;
      }
      for (const g of groups) {
        for (const item of g.mergedItems) {
          rows.push([
            m.name,
            g.natureLabel,
            item.title,
            item.taskCount,
            item.totalQuantity,
            item.completedQuantity,
            item.unit,
            item.projectNames.join(" / "),
          ]);
        }
      }
    }
    downloadCsv(
      `bao-cao-chi-tiet-${label}.csv`,
      [
        "Thành viên",
        "Tính chất công việc",
        "Đầu việc (Gộp cùng tính chất)",
        "Số đầu việc",
        "Tổng số lượng",
        "Đã hoàn thành (SL)",
        "Đơn vị",
        "Dự án",
      ],
      rows
    );
    showToast("Đã xuất file CSV chi tiết & gộp theo tính chất!");
  }

  return (
    <div className="space-y-5">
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

      <div className="clay-hero rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-12 h-12 rounded-2xl bg-white/80 border border-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(37,99,235,0.2)]">
              <LogPose3DIcon className="w-10 h-10" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-black text-slate-900">
                  {isLeader
                    ? "Báo Cáo Công Việc Toàn Team"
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
                      Leader xem tất cả ({activeWorkData.byMember.length})
                    </>
                  ) : (
                    <>
                      <User className="w-3 h-3 text-sky-600" />
                      Chỉ hiện công việc của{" "}
                      {viewer.name || activeWorkData.byMember[0]?.name || "bạn"}
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                {isLeader
                  ? "Theo dõi đầy đủ công việc chi tiết, gộp theo tính chất của tất cả thành viên và KPI các Hải đồ."
                  : "Tổng hợp chi tiết từng đầu việc, số lượng gộp theo tính chất và KPI tiến độ thuộc tài khoản của bạn."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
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
            <button
              type="button"
              onClick={handleExportCsv}
              className="clay-kpi-mint rounded-2xl hover:brightness-[0.98] text-emerald-900 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition hover:-translate-y-0.5"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="clay-pill rounded-2xl hover:bg-slate-50 text-slate-700 px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition hover:-translate-y-0.5"
            >
              <Printer className="w-3.5 h-3.5" />
              In / PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-white/80 print:hidden">
          <div className="inline-flex rounded-2xl bg-white/80 border border-white p-1 shadow-2xs">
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
              <span className="px-2">
                {weekStart} → {weekEnd}
              </span>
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
      </div>

      {loading ? (
        <div className="clay-card rounded-[26px] py-14 text-center text-sm text-slate-400">
          Đang tổng hợp báo cáo công việc...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Biểu đồ Trực Quan Hóa 3D Clay Pill KPI Dự Án & Hiệu Suất Thành Viên (kiểu Ảnh 3) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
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

              {/* Biểu đồ cột đứng 3D Clay Pill kiểu Ảnh 3 */}
              {activeWorkData.byProject.length > 0 && (
                <div className="rounded-[20px] bg-[#F7FAFF] border border-blue-100/80 px-4 pt-4 pb-3">
                  <div className="flex items-end justify-around gap-3 h-28">
                    {activeWorkData.byProject.slice(0, 7).map((p, idx) => {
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
                      const pct =
                        targetSum > 0
                          ? Math.min(100, Math.round((actualSum / targetSum) * 100))
                          : p.actuals.totalTasks > 0
                            ? Math.round(
                                (p.actuals.doneTasks / p.actuals.totalTasks) * 100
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
                      return (
                        <div
                          key={p.projectId}
                          className="flex-1 max-w-[54px] h-full flex flex-col items-center justify-end gap-1"
                          title={`${p.name}: ${pct}%`}
                        >
                          <span className="text-[10px] font-black text-slate-600 tabular-nums">
                            {pct}%
                          </span>
                          <div className="w-6 sm:w-7 flex-1 rounded-full clay-bar-track p-0.5 flex items-end overflow-hidden">
                            <div
                              className={`w-full rounded-full clay-bar-fill bg-gradient-to-b ${clayGradients[idx % clayGradients.length]} transition-all duration-500`}
                              style={{ height: `${Math.max(pct, 12)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-slate-600 truncate max-w-full text-center">
                            {p.name.split(" ")[0]}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {activeWorkData.byProject.map((p) => {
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
                  const pct =
                    targetSum > 0
                      ? Math.min(100, Math.round((actualSum / targetSum) * 100))
                      : p.actuals.totalTasks > 0
                        ? Math.round(
                            (p.actuals.doneTasks / p.actuals.totalTasks) * 100
                          )
                        : 0;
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
                        <span className="font-extrabold text-slate-700 shrink-0">
                          {targetSum > 0
                            ? `${actualSum} / ${targetSum} sp (${pct}%)`
                            : `${p.actuals.doneTasks} / ${p.actuals.totalTasks} việc (${pct}%)`}
                        </span>
                      </div>
                      <div className="h-3.5 w-full rounded-full clay-bar-track overflow-hidden flex p-0.5">
                        <div
                          className="h-full rounded-full clay-bar-fill transition-all duration-300"
                          style={{
                            width: `${Math.max(actualSum > 0 || p.actuals.doneTasks > 0 ? 6 : 0, pct)}%`,
                            backgroundColor: p.color || "#3b82f6",
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-3 text-[10px] font-medium text-slate-500">
                        <span>Social: {p.actuals.socialDone}/{p.targets.social}</span>
                        <span>Ads: {p.actuals.adsDone}/{p.targets.ads}</span>
                        <span>Ảnh: {p.actuals.imageDone}/{p.targets.image}</span>
                        <span>Video: {p.actuals.videoDone}/{p.targets.video}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="clay-card rounded-[26px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white clay-squircle flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </span>
                  <h2 className="font-display text-sm sm:text-base font-black text-slate-900">
                    {isLeader
                      ? "Tỷ Lệ Đúng Hạn & Sản Lượng Thành Viên"
                      : "Hiệu Suất & Tỷ Lệ Đúng Hạn Của Tôi"}
                  </h2>
                </div>
                <span className="text-[11px] font-bold text-slate-500">
                  % Đúng deadline
                </span>
              </div>

              <div className="space-y-3">
                {activeWorkData.byMember.map((m) => {
                  const hasTasks = m.assignedCount > 0;
                  const hasCompleted = m.completedCount > 0;
                  const displayRate = hasCompleted ? `${m.onTimeRate}%` : hasTasks ? "Chưa xong" : "—";
                  const barWidth = hasCompleted ? Math.max(6, m.onTimeRate) : 0;
                  return (
                  <div key={m.userId} className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-800 truncate">
                        {m.name}{" "}
                        <span className="font-medium text-slate-400">
                          ({m.completedCount}/{m.assignedCount} việc •{" "}
                          {m.completedQuantity ?? m.totalQuantity}/
                          {m.assignedQuantity ?? m.totalQuantity} SL)
                        </span>
                      </span>
                      <span
                        className={`font-black shrink-0 ${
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
                    </div>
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
                        style={{
                          width: `${barWidth}%`,
                        }}
                      />
                    </div>
                    {!isLeader && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-500">
                          Phân bổ tính chất công việc của bạn:
                        </div>
                        {(m.natureGroups ?? []).length === 0 ? (
                          <div className="text-xs text-slate-400">
                            Kỳ này bạn chưa có đầu việc nào được ghi nhận.
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {(m.natureGroups ?? []).map((g) => (
                              <span
                                key={g.taskType}
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50/70 px-2 py-1 text-[11px] font-bold text-sky-900"
                              >
                                <span>{g.natureLabel}:</span>
                                <span className="text-blue-700">
                                  {g.totalQuantity} {g.unit}
                                </span>
                                <span className="font-normal text-slate-500">
                                  ({g.completedQuantity}/{g.totalQuantity} xong)
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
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
            members={activeWorkData.byMember}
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
              const hasAnyOpen = activeWorkData.byMember.some(
                (m) => expandedMembers[m.userId]
              );
              if (hasAnyOpen) {
                setExpandedMembers({});
              } else {
                const next: Record<string, boolean> = {};
                for (const m of activeWorkData.byMember) {
                  if (m.assignedCount > 0) next[m.userId] = true;
                }
                setExpandedMembers(next);
              }
            }}
          />

          <WeeklyReportsProjectsTable
            period={period}
            projects={activeWorkData.byProject}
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
