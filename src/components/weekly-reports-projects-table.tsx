"use client";

import { BarChart3, CheckCircle2, Save } from "lucide-react";
import { formatDateVnShort } from "@/lib/report-grouping";

export interface ProjectReportSummaryRow {
  projectId: string;
  slug: string;
  name: string;
  color: string;
  kpiNote: string | null;
  targets: { social: number; ads: number; image: number; video: number };
  actuals: {
    totalTasks: number;
    doneTasks: number;
    totalQuantity?: number;
    doneQuantity?: number;
    socialTotal?: number;
    socialDone: number;
    adsTotal?: number;
    adsDone: number;
    imageTotal?: number;
    imageDone: number;
    videoTotal?: number;
    videoDone: number;
    otherTotal?: number;
    otherDone?: number;
    onTimeCount: number;
    lateCount: number;
  };
  note: {
    highlights: string | null;
    blockers: string | null;
    proposals: string | null;
    author?: { name: string } | null;
  } | null;
}

interface WeeklyReportsProjectsTableProps {
  period: "WEEKLY" | "MONTHLY";
  weekStart?: string;
  weekEnd?: string;
  monthKey?: string;
  projects: ProjectReportSummaryRow[];
  weeklyProjects: ProjectReportSummaryRow[];
  drafts: Record<
    string,
    { highlights: string; blockers: string; proposals: string }
  >;
  savingId: string | null;
  savedId: string | null;
  onUpdateDraft: (
    projectId: string,
    field: "highlights" | "blockers" | "proposals",
    value: string
  ) => void;
  onSaveNote: (projectId: string) => void;
}

function MetricCell({
  done,
  total,
  target,
  toneClass,
}: {
  done: number;
  total: number;
  target: number;
  toneClass: string;
}) {
  if (total === 0 && target === 0 && done === 0) {
    return <span className="text-slate-300 font-medium">—</span>;
  }

  const denominator = target > 0 ? target : total;
  const pct = denominator > 0 ? Math.round((done / denominator) * 100) : 0;

  return (
    <div className="space-y-0.5">
      <span
        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-extrabold tabular-nums ${
          done > 0 ? toneClass : "border-slate-200 bg-slate-50 text-slate-600"
        }`}
      >
        {done}/{denominator}
      </span>
      {target > 0 && total > 0 && (
        <div className="text-[10px] text-slate-400 font-medium tabular-nums">
          Giao: {total} ({Math.min(999, pct)}%)
        </div>
      )}
    </div>
  );
}

export function WeeklyReportsProjectsTable({
  period,
  weekStart,
  weekEnd,
  monthKey,
  projects,
  weeklyProjects,
  drafts,
  savingId,
  savedId,
  onUpdateDraft,
  onSaveNote,
}: WeeklyReportsProjectsTableProps) {
  const periodDisplay =
    period === "WEEKLY" && weekStart && weekEnd
      ? `Tuần ${formatDateVnShort(weekStart)} → ${formatDateVnShort(weekEnd)}`
      : period === "MONTHLY" && monthKey
        ? `Tháng ${monthKey.split("-").reverse().join("/")}`
        : period === "WEEKLY"
          ? "Tuần"
          : "Tháng";

  const totals = projects.reduce(
    (acc, r) => {
      const socialTotal = r.actuals.socialTotal ?? r.actuals.socialDone;
      const adsTotal = r.actuals.adsTotal ?? r.actuals.adsDone;
      const imageTotal = r.actuals.imageTotal ?? r.actuals.imageDone;
      const videoTotal = r.actuals.videoTotal ?? r.actuals.videoDone;
      const otherTotal = r.actuals.otherTotal ?? 0;
      const otherDone = r.actuals.otherDone ?? 0;
      const totalQty =
        r.actuals.totalQuantity ??
        socialTotal + adsTotal + imageTotal + videoTotal + otherTotal;
      const doneQty =
        r.actuals.doneQuantity ??
        r.actuals.socialDone +
          r.actuals.adsDone +
          r.actuals.imageDone +
          r.actuals.videoDone +
          otherDone;

      acc.totalTasks += r.actuals.totalTasks;
      acc.doneTasks += r.actuals.doneTasks;
      acc.totalQty += totalQty;
      acc.doneQty += doneQty;
      acc.socialDone += r.actuals.socialDone;
      acc.socialTotal += socialTotal;
      acc.socialTarget += r.targets.social;
      acc.adsDone += r.actuals.adsDone;
      acc.adsTotal += adsTotal;
      acc.adsTarget += r.targets.ads;
      acc.imageDone += r.actuals.imageDone;
      acc.imageTotal += imageTotal;
      acc.imageTarget += r.targets.image;
      acc.videoDone += r.actuals.videoDone;
      acc.videoTotal += videoTotal;
      acc.videoTarget += r.targets.video;
      acc.otherDone += otherDone;
      acc.otherTotal += otherTotal;
      acc.onTime += r.actuals.onTimeCount;
      acc.late += r.actuals.lateCount;
      return acc;
    },
    {
      totalTasks: 0,
      doneTasks: 0,
      totalQty: 0,
      doneQty: 0,
      socialDone: 0,
      socialTotal: 0,
      socialTarget: 0,
      adsDone: 0,
      adsTotal: 0,
      adsTarget: 0,
      imageDone: 0,
      imageTotal: 0,
      imageTarget: 0,
      videoDone: 0,
      videoTotal: 0,
      videoTarget: 0,
      otherDone: 0,
      otherTotal: 0,
      onTime: 0,
      late: 0,
    }
  );

  const totalTargetSum =
    totals.socialTarget +
    totals.adsTarget +
    totals.imageTarget +
    totals.videoTarget;
  const totalActualForTarget =
    totals.socialDone + totals.adsDone + totals.imageDone + totals.videoDone;
  const grandPct =
    totalTargetSum > 0
      ? Math.min(100, Math.round((totalActualForTarget / totalTargetSum) * 100))
      : totals.totalQty > 0
        ? Math.round((totals.doneQty / totals.totalQty) * 100)
        : 0;

  return (
    <>
      <div
        data-testid="report-projects-table-card"
        className="clay-card rounded-[24px] overflow-hidden report-print-table report-print-avoid-break"
      >
        <div className="px-5 py-4 border-b border-amber-100 bg-gradient-to-r from-[#FFF9EC] via-white to-[#F5FAFF] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Khối Lượng &amp; Tiến Độ KPI Theo Dự Án{" "}
                <span className="text-amber-700 font-bold">
                  ({periodDisplay})
                </span>
              </h2>
              <p className="text-[11px] text-slate-500 font-medium print:hidden">
                Hiển thị <b>Đã xong / KPI</b> (nếu dự án có cài KPI) hoặc{" "}
                <b>Đã xong / Tổng giao</b> thực tế trong kỳ — đồng bộ trực tiếp vào Excel &amp; PDF
              </p>
            </div>
          </div>

          <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-extrabold text-amber-900 tabular-nums">
            {totals.doneQty}/{totals.totalQty} SL • {totals.doneTasks}/
            {totals.totalTasks} việc ({grandPct}%)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-slate-500 text-[11px] uppercase tracking-wide">
                <th className="py-3 px-4">Dự án</th>
                <th className="py-3 px-4 min-w-[170px]">Tiến độ chung</th>
                <th className="py-3 px-3 text-center">Social</th>
                <th className="py-3 px-3 text-center">Ads</th>
                <th className="py-3 px-3 text-center">Ảnh</th>
                <th className="py-3 px-3 text-center">Video</th>
                <th className="py-3 px-3 text-center">Khác / Seeding</th>
                <th className="py-3 px-4 text-center">Đúng hạn / Trễ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projects.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-sm text-slate-400"
                  >
                    Chưa có dữ liệu dự án trong phạm vi lọc này.
                  </td>
                </tr>
              ) : (
                projects.map((r) => {
                  const socialTotal =
                    r.actuals.socialTotal ?? r.actuals.socialDone;
                  const adsTotal = r.actuals.adsTotal ?? r.actuals.adsDone;
                  const imageTotal =
                    r.actuals.imageTotal ?? r.actuals.imageDone;
                  const videoTotal =
                    r.actuals.videoTotal ?? r.actuals.videoDone;
                  const otherTotal = r.actuals.otherTotal ?? 0;
                  const otherDone = r.actuals.otherDone ?? 0;
                  const totalQty =
                    r.actuals.totalQuantity ??
                    socialTotal + adsTotal + imageTotal + videoTotal + otherTotal;
                  const doneQty =
                    r.actuals.doneQuantity ??
                    r.actuals.socialDone +
                      r.actuals.adsDone +
                      r.actuals.imageDone +
                      r.actuals.videoDone +
                      otherDone;

                  const targetSum =
                    r.targets.social +
                    r.targets.ads +
                    r.targets.image +
                    r.targets.video;
                  const actualForTarget =
                    r.actuals.socialDone +
                    r.actuals.adsDone +
                    r.actuals.imageDone +
                    r.actuals.videoDone;
                  const pct =
                    targetSum > 0
                      ? Math.min(
                          100,
                          Math.round((actualForTarget / targetSum) * 100)
                        )
                      : totalQty > 0
                        ? Math.round((doneQty / totalQty) * 100)
                        : r.actuals.totalTasks > 0
                          ? Math.round(
                              (r.actuals.doneTasks / r.actuals.totalTasks) * 100
                            )
                          : 0;
                  const hasWork = r.actuals.totalTasks > 0 || totalQty > 0;
                  const onTimeRate =
                    r.actuals.doneTasks > 0
                      ? Math.round(
                          (r.actuals.onTimeCount / r.actuals.doneTasks) * 100
                        )
                      : null;

                  return (
                    <tr
                      key={r.projectId}
                      className={`hover:bg-amber-50/30 transition ${
                        !hasWork ? "bg-slate-50/30" : ""
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 mt-1 ring-2 ring-slate-100"
                            style={{ backgroundColor: r.color }}
                          />
                          <div className="min-w-0">
                            <div className="font-extrabold text-slate-900">
                              {r.name}
                            </div>
                            {r.kpiNote && (
                              <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                                {r.kpiNote}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {!hasWork && targetSum === 0 ? (
                          <span className="text-xs text-slate-400">
                            Chưa có việc kỳ này
                          </span>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-extrabold text-slate-800 tabular-nums">
                                {doneQty}/{totalQty} SL
                                <span className="text-[10.5px] font-medium text-slate-400 ml-1">
                                  ({r.actuals.doneTasks}/{r.actuals.totalTasks}{" "}
                                  việc)
                                </span>
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-black tabular-nums ${
                                  pct >= 80
                                    ? "bg-emerald-100 text-emerald-800"
                                    : pct >= 50
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-sky-100 text-sky-800"
                                }`}
                              >
                                {pct}%
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${Math.max(doneQty > 0 ? 6 : 0, pct)}%`,
                                  backgroundColor: r.color || "#3b82f6",
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <MetricCell
                          done={r.actuals.socialDone}
                          total={socialTotal}
                          target={r.targets.social}
                          toneClass="border-sky-200 bg-sky-50 text-sky-900"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <MetricCell
                          done={r.actuals.adsDone}
                          total={adsTotal}
                          target={r.targets.ads}
                          toneClass="border-indigo-200 bg-indigo-50 text-indigo-900"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <MetricCell
                          done={r.actuals.imageDone}
                          total={imageTotal}
                          target={r.targets.image}
                          toneClass="border-rose-200 bg-rose-50 text-rose-900"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <MetricCell
                          done={r.actuals.videoDone}
                          total={videoTotal}
                          target={r.targets.video}
                          toneClass="border-amber-200 bg-amber-50 text-amber-950"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <MetricCell
                          done={otherDone}
                          total={otherTotal}
                          target={0}
                          toneClass="border-violet-200 bg-violet-50 text-violet-900"
                        />
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {!hasWork ? (
                          <span className="text-slate-300">—</span>
                        ) : (
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                              {r.actuals.onTimeCount}
                              {onTimeRate !== null ? ` (${onTimeRate}%)` : ""}
                            </span>
                            {r.actuals.lateCount > 0 && (
                              <span className="rounded-full bg-rose-50 border border-rose-200 text-rose-700 px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                                Trễ {r.actuals.lateCount}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {projects.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-amber-200 bg-amber-50/70 text-xs font-extrabold text-slate-900">
                  <td className="py-3 px-4">
                    TỔNG CÁC DỰ ÁN ({projects.length})
                  </td>
                  <td className="py-3 px-4 text-amber-950 tabular-nums">
                    {totals.doneQty}/{totals.totalQty} SL ({totals.doneTasks}/
                    {totals.totalTasks} việc • {grandPct}%)
                  </td>
                  <td className="py-3 px-3 text-center text-sky-900 tabular-nums">
                    {totals.socialTotal > 0 || totals.socialTarget > 0
                      ? `${totals.socialDone}/${totals.socialTarget || totals.socialTotal}`
                      : "—"}
                  </td>
                  <td className="py-3 px-3 text-center text-indigo-900 tabular-nums">
                    {totals.adsTotal > 0 || totals.adsTarget > 0
                      ? `${totals.adsDone}/${totals.adsTarget || totals.adsTotal}`
                      : "—"}
                  </td>
                  <td className="py-3 px-3 text-center text-rose-900 tabular-nums">
                    {totals.imageTotal > 0 || totals.imageTarget > 0
                      ? `${totals.imageDone}/${totals.imageTarget || totals.imageTotal}`
                      : "—"}
                  </td>
                  <td className="py-3 px-3 text-center text-amber-950 tabular-nums">
                    {totals.videoTotal > 0 || totals.videoTarget > 0
                      ? `${totals.videoDone}/${totals.videoTarget || totals.videoTotal}`
                      : "—"}
                  </td>
                  <td className="py-3 px-3 text-center text-violet-900 tabular-nums">
                    {totals.otherTotal > 0
                      ? `${totals.otherDone}/${totals.otherTotal}`
                      : "—"}
                  </td>
                  <td className="py-3 px-4 text-center whitespace-nowrap">
                    <span className="text-emerald-700 font-black tabular-nums">
                      {totals.onTime} đúng hạn
                    </span>
                    {totals.late > 0 && (
                      <span className="ml-1.5 rounded-full bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px]">
                        Trễ {totals.late}
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {period === "WEEKLY" && (
        <>
          {weeklyProjects.some((r) => {
            const d = drafts[r.projectId];
            return Boolean(
              d?.highlights?.trim() || d?.blockers?.trim() || d?.proposals?.trim()
            );
          }) && (
            <div className="hidden print:block rounded-2xl border border-slate-300 overflow-hidden report-print-table report-print-avoid-break">
              <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 text-xs font-extrabold text-slate-900">
                Ghi chú Báo cáo Tuần — Điểm nổi bật · Vướng mắc · Đề xuất
              </div>
              <table className="w-full text-left border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <th className="py-2 px-3 w-[18%]">Dự án</th>
                    <th className="py-2 px-3 w-[28%]">Kết quả nổi bật</th>
                    <th className="py-2 px-3 w-[27%]">Vướng mắc / Phát sinh</th>
                    <th className="py-2 px-3 w-[27%]">Đề xuất tuần tới</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {weeklyProjects
                    .filter((r) => {
                      const d = drafts[r.projectId];
                      return Boolean(
                        d?.highlights?.trim() ||
                          d?.blockers?.trim() ||
                          d?.proposals?.trim()
                      );
                    })
                    .map((r) => {
                      const d = drafts[r.projectId];
                      return (
                        <tr key={`print-note-${r.projectId}`}>
                          <td className="py-2 px-3 font-bold text-slate-900 align-top">
                            {r.name}
                          </td>
                          <td className="py-2 px-3 whitespace-pre-line align-top">
                            {d?.highlights?.trim() || "—"}
                          </td>
                          <td className="py-2 px-3 whitespace-pre-line align-top">
                            {d?.blockers?.trim() || "—"}
                          </td>
                          <td className="py-2 px-3 whitespace-pre-line align-top">
                            {d?.proposals?.trim() || "—"}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 print:hidden">
            {weeklyProjects
              .filter((r) => r.projectId !== "__NO_PROJECT__")
              .map((r) => {
                const d = drafts[r.projectId] || {
                  highlights: "",
                  blockers: "",
                  proposals: "",
                };
                return (
                  <div
                    key={r.projectId}
                    className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: r.color }}
                        />
                        <h3 className="text-sm font-bold text-slate-900">
                          Ghi chú Báo cáo Tuần — {r.name}
                        </h3>
                      </div>
                      {savedId === r.projectId && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Đã lưu
                        </span>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      value={d.highlights}
                      onChange={(e) =>
                        onUpdateDraft(r.projectId, "highlights", e.target.value)
                      }
                      placeholder="Kết quả nổi bật trong tuần..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <textarea
                      rows={2}
                      value={d.blockers}
                      onChange={(e) =>
                        onUpdateDraft(r.projectId, "blockers", e.target.value)
                      }
                      placeholder="Phát sinh / Vướng mắc / Khó khăn..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <textarea
                      rows={2}
                      value={d.proposals}
                      onChange={(e) =>
                        onUpdateDraft(r.projectId, "proposals", e.target.value)
                      }
                      placeholder="Đề xuất cải thiện tuần tới..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingId === r.projectId}
                        onClick={() => onSaveNote(r.projectId)}
                        className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingId === r.projectId ? "Đang lưu..." : "Lưu ghi chú"}
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </>
      )}
    </>
  );
}
