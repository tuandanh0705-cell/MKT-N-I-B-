"use client";

import { Fragment } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Layers,
  ListChecks,
  Users,
} from "lucide-react";
import { PirateAvatar } from "@/components/pirate-art";
import { TaskStatusBadge } from "@/components/status-badge";
import {
  computeTeamWorkloadSummary,
  formatDateVnShort,
  TASK_NATURE_META,
  type MemberDetailedTaskRow,
  type MemberNatureGroup,
} from "@/lib/report-grouping";

export interface MemberReportScoreRow {
  userId: string;
  name: string;
  title: string;
  departmentScope: string;
  avatarColor: string;
  pirateCharacter?: string | null;
  assignedCount: number;
  completedCount: number;
  activeCount: number;
  onTimeCount: number;
  lateCount: number;
  onTimeRate: number;
  dailyKpiTargetSummary?: string;
  kpiWorkingDays?: number;
  kpiExpectedQty?: number;
  kpiDoneQty?: number;
  kpiCompletionRate?: number;
  totalQuantity: number;
  assignedQuantity?: number;
  completedQuantity?: number;
  natureGroups?: MemberNatureGroup[];
  detailedTasks?: MemberDetailedTaskRow[];
  revisionTotal: number;
}

interface WeeklyReportsMembersTableProps {
  isLeader: boolean;
  period: "WEEKLY" | "MONTHLY";
  weekStart: string;
  weekEnd: string;
  monthKey: string;
  members: MemberReportScoreRow[];
  expandedMembers: Record<string, boolean>;
  memberDetailMode: "GROUPED" | "ALL";
  onChangeDetailMode: (mode: "GROUPED" | "ALL") => void;
  onToggleMember: (userId: string) => void;
  onToggleAllMembers: () => void;
}

function getNatureChipStyle(taskType: MemberNatureGroup["taskType"]): string {
  const bucket = TASK_NATURE_META[taskType]?.bucket ?? "others";
  switch (bucket) {
    case "posts":
      return "border-sky-200 bg-sky-50/90 text-sky-900";
    case "images":
      return "border-rose-200 bg-rose-50/90 text-rose-900";
    case "videos":
      return "border-amber-200 bg-amber-50/90 text-amber-950";
    default:
      return "border-violet-200 bg-violet-50/90 text-violet-900";
  }
}

export function WeeklyReportsMembersTable({
  isLeader,
  period,
  weekStart,
  weekEnd,
  monthKey,
  members,
  expandedMembers,
  memberDetailMode,
  onChangeDetailMode,
  onToggleMember,
  onToggleAllMembers,
}: WeeklyReportsMembersTableProps) {
  const hasAnyOpen = members.some((m) => expandedMembers[m.userId]);
  const teamSummary = computeTeamWorkloadSummary(members);
  const periodDisplay =
    period === "WEEKLY"
      ? `Tuần ${formatDateVnShort(weekStart)} → ${formatDateVnShort(weekEnd)}`
      : `Tháng ${monthKey.split("-").reverse().join("/")}`;

  return (
    <div
      data-testid="report-members-table-card"
      className="clay-card rounded-[24px] overflow-hidden report-print-table"
    >
      <div className="px-5 py-4 border-b border-sky-100/90 bg-gradient-to-r from-[#F5FAFF] via-white to-[#FFFDF5] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white clay-squircle flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              {isLeader
                ? "Bảng Tổng Hợp Khối Lượng & Chi Tiết Thành Viên Team"
                : "Chi Tiết Khối Lượng Công Việc Của Tôi"}{" "}
              <span className="text-blue-700 font-bold">({periodDisplay})</span>
            </h2>
            <p className="text-[11px] text-slate-500 font-medium print:hidden">
              Xếp theo khối lượng từ cao → thấp • Bấm vào từng thành viên để xem chi tiết từng đầu việc &amp; link sản phẩm
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => onChangeDetailMode("ALL")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                memberDetailMode === "ALL"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-amber-600" />
              Từng đầu việc
            </button>
            <button
              type="button"
              onClick={() => onChangeDetailMode("GROUPED")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                memberDetailMode === "GROUPED"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-sky-600" />
              Gộp cùng tên
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAllMembers}
            className="rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 px-3 py-1.5 text-xs font-bold cursor-pointer transition"
          >
            {hasAnyOpen
              ? "Thu gọn chi tiết"
              : isLeader
                ? "Mở chi tiết tất cả"
                : "Mở chi tiết"}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-slate-500 text-[11px] uppercase tracking-wide">
              <th className="py-3 px-4">Thành viên</th>
              <th className="py-3 px-4">Phân bổ khối lượng</th>
              <th className="py-3 px-4 min-w-[180px]">Tiến độ (Xong / Tổng)</th>
              <th className="py-3 px-4">KPI cá nhân</th>
              <th className="py-3 px-4">Đúng hạn &amp; Sửa</th>
              <th className="py-3 px-4 text-right print:hidden">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-10 text-center text-sm text-slate-400"
                >
                  Không có thành viên nào khớp bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              members.map((m) => {
                const isExpanded = Boolean(expandedMembers[m.userId]);
                const natureGroups = m.natureGroups ?? [];
                const detailedTasks = m.detailedTasks ?? [];
                const assignedQty = m.assignedQuantity ?? m.totalQuantity;
                const completedQty = m.completedQuantity ?? m.totalQuantity;
                const hasWork = m.assignedCount > 0;
                const pct =
                  assignedQty > 0
                    ? Math.round((completedQty / assignedQty) * 100)
                    : 0;

                return (
                  <Fragment key={m.userId}>
                    <tr
                      onClick={() => {
                        if (!hasWork) return;
                        onToggleMember(m.userId);
                      }}
                      className={`transition ${
                        hasWork
                          ? "hover:bg-sky-50/50 cursor-pointer"
                          : "bg-slate-50/40 text-slate-400"
                      } ${isExpanded ? "bg-sky-50/60" : ""}`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <PirateAvatar
                            name={m.name}
                            color={m.avatarColor}
                            scope={m.departmentScope}
                            pirateCharacter={m.pirateCharacter}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div
                              className={`font-extrabold truncate ${
                                hasWork ? "text-slate-900" : "text-slate-500"
                              }`}
                            >
                              {m.name}
                            </div>
                            <div className="text-[11px] text-slate-400 font-medium truncate max-w-[160px]">
                              {m.title}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 max-w-sm">
                        {natureGroups.length === 0 ? (
                          <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-400 px-2.5 py-0.5 text-[11px] font-semibold">
                            Chưa có đầu việc kỳ này
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {natureGroups.map((g) => (
                              <span
                                key={g.taskType}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getNatureChipStyle(
                                  g.taskType
                                )}`}
                              >
                                <span>
                                  {TASK_NATURE_META[g.taskType]?.shortLabel ||
                                    g.natureLabel}
                                  :
                                </span>
                                <span className="font-black">
                                  {g.completedQuantity}/{g.totalQuantity} {g.unit}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {!hasWork ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-extrabold text-slate-800 tabular-nums">
                                {completedQty}/{assignedQty} SL
                                <span className="text-[11px] font-medium text-slate-400 ml-1">
                                  ({m.completedCount}/{m.assignedCount} việc)
                                </span>
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-black tabular-nums ${
                                  pct >= 80
                                    ? "bg-emerald-100 text-emerald-800"
                                    : pct >= 50
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-rose-100 text-rose-700"
                                }`}
                              >
                                {pct}%
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  pct >= 80
                                    ? "bg-gradient-to-r from-emerald-400 to-teal-500"
                                    : pct >= 50
                                      ? "bg-gradient-to-r from-amber-400 to-orange-400"
                                      : "bg-gradient-to-r from-sky-400 to-blue-500"
                                }`}
                                style={{
                                  width: `${Math.max(completedQty > 0 ? 6 : 0, pct)}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </td>

                      <td
                        className="py-3 px-4 whitespace-nowrap"
                        title={
                          m.dailyKpiTargetSummary
                            ? `KPI ngày: ${m.dailyKpiTargetSummary} (${m.kpiWorkingDays ?? 0} ngày làm việc)`
                            : undefined
                        }
                      >
                        {(m.kpiExpectedQty ?? 0) > 0 ? (
                          <div className="space-y-0.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                                (m.kpiCompletionRate ?? 0) >= 100
                                  ? "bg-emerald-100 text-emerald-800"
                                  : (m.kpiCompletionRate ?? 0) >= 60
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {m.kpiDoneQty ?? 0}/{m.kpiExpectedQty} (
                              {m.kpiCompletionRate ?? 0}%)
                            </span>
                            <div className="text-[10px] text-slate-400 font-medium">
                              {m.kpiWorkingDays ?? 0} ngày công
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {!hasWork ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-xs font-extrabold tabular-nums ${
                                m.completedCount === 0
                                  ? "text-slate-400 font-semibold"
                                  : m.onTimeRate >= 85
                                    ? "text-emerald-700"
                                    : m.onTimeRate >= 60
                                      ? "text-amber-700"
                                      : "text-rose-700"
                              }`}
                            >
                              {m.completedCount > 0
                                ? `${m.onTimeRate}%`
                                : "Chưa xong"}
                            </span>
                            {m.lateCount > 0 && (
                              <span className="rounded-full bg-rose-50 border border-rose-200 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                                Trễ {m.lateCount}
                              </span>
                            )}
                            {m.revisionTotal > 0 && (
                              <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-1.5 py-0.5 text-[10px] font-bold">
                                Sửa {m.revisionTotal}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right print:hidden">
                        {hasWork && (
                          <span className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-2xs">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-blue-600" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            {isExpanded ? "Ẩn" : `${m.assignedCount} việc`}
                          </span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && hasWork && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={6} className="px-4 py-3.5">
                          <div className="rounded-2xl border border-sky-100 bg-white p-3.5 space-y-3 shadow-2xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-extrabold text-slate-800">
                                  Tổng hợp ({m.name}):
                                </span>
                                {natureGroups.map((g) => (
                                  <span
                                    key={g.taskType}
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${getNatureChipStyle(
                                      g.taskType
                                    )}`}
                                  >
                                    <span>{g.natureLabel}:</span>
                                    <span className="font-black">
                                      {g.completedQuantity}/{g.totalQuantity}{" "}
                                      {g.unit}
                                    </span>
                                    <span className="text-[11px] font-normal opacity-75">
                                      ({g.taskCount} việc)
                                    </span>
                                  </span>
                                ))}
                              </div>
                              <Link
                                href={`/outputs?memberId=${m.userId}`}
                                className="print:hidden rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 shrink-0 transition"
                              >
                                Xem Output (Content / Ảnh) →
                              </Link>
                            </div>

                            {memberDetailMode === "GROUPED" ? (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                                      <th className="py-2 px-2.5">Tính chất</th>
                                      <th className="py-2 px-2.5">
                                        Đầu việc (Gộp cùng tên)
                                      </th>
                                      <th className="py-2 px-2.5">Dự án</th>
                                      <th className="py-2 px-2.5">Số lượng</th>
                                      <th className="py-2 px-2.5">Trạng thái</th>
                                      <th className="py-2 px-2.5">Link SP</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {natureGroups.flatMap((g) =>
                                      g.mergedItems.map((item) => (
                                        <tr
                                          key={item.mergeKey}
                                          className="hover:bg-slate-50/70"
                                        >
                                          <td className="py-2 px-2.5 font-bold text-sky-800 whitespace-nowrap">
                                            {g.natureLabel}
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span className="font-semibold text-slate-900">
                                                {item.title}
                                              </span>
                                              {item.taskCount > 1 && (
                                                <span className="rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 px-1.5 py-0.5 text-[10px] font-extrabold">
                                                  ×{item.taskCount} việc
                                                </span>
                                              )}
                                              <span className="text-[10px] font-mono text-slate-400">
                                                [{item.codes.join(", ")}]
                                              </span>
                                            </div>
                                          </td>
                                          <td className="py-2 px-2.5 text-slate-600">
                                            {item.projectNames.join(", ")}
                                          </td>
                                          <td className="py-2 px-2.5 font-extrabold text-blue-700 whitespace-nowrap">
                                            {item.completedQuantity}/
                                            {item.totalQuantity} {item.unit}
                                          </td>
                                          <td className="py-2 px-2.5 whitespace-nowrap">
                                            {item.taskCount === 1 ? (
                                              <TaskStatusBadge
                                                status={item.latestStatus}
                                              />
                                            ) : (
                                              <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px] font-bold">
                                                {item.completedCount}/
                                                {item.taskCount} việc xong
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-2.5 whitespace-nowrap">
                                            {item.outputLink ? (
                                              <a
                                                href={item.outputLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={(e) =>
                                                  e.stopPropagation()
                                                }
                                                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 px-2 py-0.5 text-[11px] font-bold transition"
                                              >
                                                Mở link
                                                <ExternalLink className="w-3 h-3" />
                                              </a>
                                            ) : (
                                              <span className="text-slate-300">
                                                —
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                                      <th className="py-2 px-2.5">Mã</th>
                                      <th className="py-2 px-2.5">
                                        Tên đầu việc
                                      </th>
                                      <th className="py-2 px-2.5">Tính chất</th>
                                      <th className="py-2 px-2.5">Dự án</th>
                                      <th className="py-2 px-2.5">SL</th>
                                      <th className="py-2 px-2.5">Trạng thái</th>
                                      <th className="py-2 px-2.5">
                                        Deadline / Ngày
                                      </th>
                                      <th className="py-2 px-2.5">
                                        Link bài / SP
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {detailedTasks.map((t) => (
                                      <tr
                                        key={t.id}
                                        className="hover:bg-slate-50/70"
                                      >
                                        <td className="py-2 px-2.5 font-mono font-bold text-slate-500 whitespace-nowrap">
                                          {t.code}
                                        </td>
                                        <td className="py-2 px-2.5 font-semibold text-slate-900">
                                          {t.title}
                                        </td>
                                        <td className="py-2 px-2.5 text-sky-800 font-semibold whitespace-nowrap">
                                          {t.natureLabel}
                                        </td>
                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                                            <span
                                              className="w-2 h-2 rounded-full shrink-0"
                                              style={{
                                                backgroundColor: t.projectColor,
                                              }}
                                            />
                                            {t.projectName}
                                          </span>
                                        </td>
                                        <td className="py-2 px-2.5 font-extrabold text-blue-700 whitespace-nowrap">
                                          {t.completedQuantity}/{t.quantity}{" "}
                                          {t.unit}
                                        </td>
                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                          <div className="inline-flex items-center gap-1">
                                            <TaskStatusBadge status={t.status} />
                                            {t.wasLate && (
                                              <span className="rounded-full bg-rose-50 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                                                Trễ
                                              </span>
                                            )}
                                          </div>
                                        </td>
                                        <td className="py-2 px-2.5 text-slate-500 whitespace-nowrap tabular-nums">
                                          {formatDateVnShort(
                                            t.dueDateStr || t.dateStr
                                          )}
                                        </td>
                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                          {t.outputLink ? (
                                            <a
                                              href={t.outputLink}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              onClick={(e) =>
                                                e.stopPropagation()
                                              }
                                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 px-2 py-0.5 text-[11px] font-bold transition"
                                            >
                                              Mở link
                                              <ExternalLink className="w-3 h-3" />
                                            </a>
                                          ) : (
                                            <span className="text-slate-300">
                                              —
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>

          {members.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-blue-200 bg-blue-50/75 text-xs font-extrabold text-slate-900">
                <td className="py-3 px-4">
                  TỔNG TOÀN TEAM ({teamSummary.activeMembers}/
                  {teamSummary.totalMembers} có việc)
                </td>
                <td className="py-3 px-4">
                  <div className="flex flex-wrap gap-1.5">
                    {teamSummary.buckets.posts.totalQty > 0 && (
                      <span className="rounded-full bg-white border border-sky-200 text-sky-900 px-2 py-0.5 text-[11px] font-extrabold">
                        {teamSummary.buckets.posts.doneQty}/
                        {teamSummary.buckets.posts.totalQty} bài
                      </span>
                    )}
                    {teamSummary.buckets.images.totalQty > 0 && (
                      <span className="rounded-full bg-white border border-rose-200 text-rose-900 px-2 py-0.5 text-[11px] font-extrabold">
                        {teamSummary.buckets.images.doneQty}/
                        {teamSummary.buckets.images.totalQty} ảnh
                      </span>
                    )}
                    {teamSummary.buckets.videos.totalQty > 0 && (
                      <span className="rounded-full bg-white border border-amber-200 text-amber-950 px-2 py-0.5 text-[11px] font-extrabold">
                        {teamSummary.buckets.videos.doneQty}/
                        {teamSummary.buckets.videos.totalQty} video
                      </span>
                    )}
                    {teamSummary.buckets.others.totalQty > 0 && (
                      <span className="rounded-full bg-white border border-violet-200 text-violet-900 px-2 py-0.5 text-[11px] font-extrabold">
                        {teamSummary.buckets.others.doneQty}/
                        {teamSummary.buckets.others.totalQty} việc khác
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4 text-blue-900 tabular-nums">
                  {teamSummary.doneQuantity}/{teamSummary.totalQuantity} SL (
                  {teamSummary.doneTasks}/{teamSummary.totalTasks} việc •{" "}
                  {teamSummary.quantityRate}%)
                </td>
                <td className="py-3 px-4 text-slate-400">—</td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <span className="text-emerald-700 font-black">
                    {teamSummary.onTimeRate !== null
                      ? `${teamSummary.onTimeRate}%`
                      : "—"}
                  </span>
                  {teamSummary.lateCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px]">
                      Trễ {teamSummary.lateCount}
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 print:hidden" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
