"use client";

import { useMemo } from "react";
import { Briefcase, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import type { AuthUser } from "@/lib/auth";
import { getVnDateString, getVnWeekBoundsFromStart } from "@/lib/dates";
import {
  WORK_DAY_KEYS,
  WORK_DAY_LABELS,
  WORK_SHIFT_META,
  WORK_SHIFT_VALUES,
  type WeeklyShiftsMap,
  type WorkDayKey,
  type WorkScheduleEntry,
  type WorkShiftValue,
} from "@/lib/work-schedule";
import { PirateAvatar } from "@/components/pirate-art";

function formatShortDdMm(yyyyMmDd: string): string {
  if (!yyyyMmDd || yyyyMmDd.length < 10) return yyyyMmDd;
  return `${yyyyMmDd.slice(8, 10)}/${yyyyMmDd.slice(5, 7)}`;
}

export function buildWeekDayDates(weekStartStr: string): Array<{
  dayKey: WorkDayKey;
  label: string;
  dateStr: string;
  displayDate: string;
}> {
  const anchor = new Date(`${weekStartStr}T12:00:00+07:00`);
  return WORK_DAY_KEYS.map((dayKey, idx) => {
    const d = new Date(anchor.getTime() + idx * 24 * 60 * 60 * 1000);
    const dateStr = getVnDateString(d);
    return {
      dayKey,
      label: WORK_DAY_LABELS[dayKey],
      dateStr,
      displayDate: formatShortDdMm(dateStr),
    };
  });
}

const WORK_PRESETS: Array<{
  id: string;
  label: string;
  shifts: WeeklyShiftsMap;
}> = [
  {
    id: "full_t2_t7_morning",
    label: "T2–T6 + Sáng T7",
    shifts: {
      mon: "FULL_OFFICE",
      tue: "FULL_OFFICE",
      wed: "FULL_OFFICE",
      thu: "FULL_OFFICE",
      fri: "FULL_OFFICE",
      sat: "MORNING_OFFICE",
      sun: "OFF",
    },
  },
  {
    id: "full_t2_t6",
    label: "Full T2–T6",
    shifts: {
      mon: "FULL_OFFICE",
      tue: "FULL_OFFICE",
      wed: "FULL_OFFICE",
      thu: "FULL_OFFICE",
      fri: "FULL_OFFICE",
      sat: "OFF",
      sun: "OFF",
    },
  },
  {
    id: "wfh_t2_t6",
    label: "WFH T2–T6",
    shifts: {
      mon: "WFH",
      tue: "WFH",
      wed: "WFH",
      thu: "WFH",
      fri: "WFH",
      sat: "OFF",
      sun: "OFF",
    },
  },
];

export function ScheduleWorkRegisterForm({
  currentWeekStart,
  nextWeekStart,
  selectedWeekStart,
  onSelectWeekStart,
  shifts,
  onShiftsChange,
  note,
  onNoteChange,
  hasExistingForMe,
  saving,
  loadingWeek,
  onSubmit,
}: {
  currentWeekStart: string;
  nextWeekStart: string;
  selectedWeekStart: string;
  onSelectWeekStart: (weekStart: string) => void;
  shifts: WeeklyShiftsMap;
  onShiftsChange: (next: WeeklyShiftsMap) => void;
  note: string;
  onNoteChange: (next: string) => void;
  hasExistingForMe: boolean;
  saving: boolean;
  loadingWeek: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const currentRange = useMemo(() => {
    const b = getVnWeekBoundsFromStart(currentWeekStart);
    return `${formatShortDdMm(b.weekStartStr)}–${formatShortDdMm(b.weekEndStr)}`;
  }, [currentWeekStart]);

  const nextRange = useMemo(() => {
    const b = getVnWeekBoundsFromStart(nextWeekStart);
    return `${formatShortDdMm(b.weekStartStr)}–${formatShortDdMm(b.weekEndStr)}`;
  }, [nextWeekStart]);

  const dayColumns = useMemo(
    () => buildWeekDayDates(selectedWeekStart),
    [selectedWeekStart]
  );

  function setDayShift(dayKey: WorkDayKey, shift: WorkShiftValue) {
    onShiftsChange({ ...shifts, [dayKey]: shift });
  }

  return (
    <form
      data-testid="work-schedule-register-form"
      onSubmit={onSubmit}
      className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Briefcase className="w-4 h-4 text-emerald-600 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900">
            Đăng Ký Lịch Làm Việc
          </h2>
          {hasExistingForMe && (
            <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Đã đăng ký
            </span>
          )}
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            data-testid="work-schedule-week-current"
            onClick={() => onSelectWeekStart(currentWeekStart)}
            className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
              selectedWeekStart === currentWeekStart
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Tuần này ({currentRange})
          </button>
          <button
            type="button"
            data-testid="work-schedule-week-next"
            onClick={() => onSelectWeekStart(nextWeekStart)}
            className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
              selectedWeekStart === nextWeekStart
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Tuần sau ({nextRange})
          </button>
        </div>
      </div>

      {/* Chọn mẫu nhanh */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-semibold text-slate-500">Điền nhanh:</span>
        {WORK_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onShiftsChange({ ...preset.shifts })}
            className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 text-slate-700 px-2 py-0.5 font-semibold transition cursor-pointer"
          >
            {preset.label}
          </button>
        ))}
        {loadingWeek && (
          <span className="inline-flex items-center gap-1 text-slate-400 ml-auto">
            <Loader2 className="w-3 h-3 animate-spin" />
            Đang tải...
          </span>
        )}
      </div>

      {/* Chọn ca từng ngày T2 -> CN */}
      <div className="space-y-1.5">
        {dayColumns.map((day) => {
          const currentShift = shifts[day.dayKey];
          return (
            <div
              key={day.dayKey}
              className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-1.5"
            >
              <div className="flex items-center gap-1.5 w-20 shrink-0">
                <span className="text-xs font-extrabold text-slate-800">
                  {day.label}
                </span>
                <span className="text-[11px] text-slate-400 font-medium">
                  {day.displayDate}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1 flex-1 justify-end">
                {WORK_SHIFT_VALUES.map((val) => {
                  const meta = WORK_SHIFT_META[val];
                  const active = currentShift === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      data-testid={`work-shift-${day.dayKey}-${val}`}
                      onClick={() => setDayShift(day.dayKey, val)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                        active
                          ? meta.activeClass
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Ghi chú lịch làm việc (tùy chọn)
        </label>
        <input
          type="text"
          data-testid="work-schedule-note-input"
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder="VD: T4 chiều đi quay studio, T6 làm sáng ở VP chiều WFH..."
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
        />
      </div>

      <button
        type="submit"
        data-testid="work-schedule-submit-btn"
        disabled={saving || loadingWeek}
        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-xs font-bold cursor-pointer transition disabled:opacity-60"
      >
        {saving
          ? "Đang lưu..."
          : hasExistingForMe
            ? "Cập Nhật Lịch Làm Việc"
            : "Lưu Đăng Ký Lịch Làm Việc"}
      </button>
    </form>
  );
}

export function ScheduleWorkTeamBoard({
  currentUser,
  selectedWeekStart,
  currentWeekStart,
  schedules,
  loading,
  onDeleteEntry,
}: {
  currentUser: AuthUser;
  selectedWeekStart: string;
  currentWeekStart: string;
  schedules: WorkScheduleEntry[];
  loading: boolean;
  onDeleteEntry: (entry: WorkScheduleEntry) => void;
}) {
  const dayColumns = useMemo(
    () => buildWeekDayDates(selectedWeekStart),
    [selectedWeekStart]
  );

  const weekLabel = useMemo(() => {
    const b = getVnWeekBoundsFromStart(selectedWeekStart);
    const range = `${formatShortDdMm(b.weekStartStr)} → ${formatShortDdMm(b.weekEndStr)}`;
    return selectedWeekStart === currentWeekStart
      ? `Tuần hiện tại • ${range}`
      : `Tuần sau • ${range}`;
  }, [selectedWeekStart, currentWeekStart]);

  const dailyWorkingCounts = useMemo(() => {
    const counts: Record<WorkDayKey, number> = {
      mon: 0,
      tue: 0,
      wed: 0,
      thu: 0,
      fri: 0,
      sat: 0,
      sun: 0,
    };
    for (const s of schedules) {
      for (const dk of WORK_DAY_KEYS) {
        if (s.shifts[dk] && s.shifts[dk] !== "OFF") {
          counts[dk] += 1;
        }
      }
    }
    return counts;
  }, [schedules]);

  return (
    <div
      data-testid="team-work-schedules-board"
      className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-slate-900">
            📋 Lịch Làm Việc Toàn Team ({schedules.length})
          </h2>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
            {weekLabel}
          </span>
        </div>
        {loading && (
          <span className="text-xs text-slate-400 inline-flex items-center gap-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Đang tải...
          </span>
        )}
      </div>

      {schedules.length === 0 ? (
        <p className="text-xs text-slate-400 italic py-6 text-center">
          Tuần này chưa có thành viên nào đăng ký lịch làm việc.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-600">
                <th className="text-left font-bold py-2 px-3 w-44">Thành viên</th>
                {dayColumns.map((d) => (
                  <th
                    key={d.dayKey}
                    className="text-center font-bold py-2 px-1.5 whitespace-nowrap"
                  >
                    <div>{d.label}</div>
                    <div className="text-[10px] font-medium text-slate-400">
                      {d.displayDate}
                    </div>
                  </th>
                ))}
                <th className="text-left font-bold py-2 px-3">Ghi chú</th>
                <th className="w-10 py-2 px-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {schedules.map((entry) => {
                const canDelete =
                  currentUser.role === "LEADER" ||
                  entry.userId === currentUser.id;
                return (
                  <tr
                    key={entry.id}
                    data-testid={`work-schedule-row-${entry.userId}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <PirateAvatar
                          name={entry.user.name}
                          color={entry.user.avatarColor}
                          scope={entry.user.departmentScope}
                          pirateCharacter={entry.user.pirateCharacter}
                          size="sm"
                          animate={false}
                        />
                        <span className="font-bold text-slate-900 truncate">
                          {entry.user.name}
                        </span>
                      </div>
                    </td>
                    {dayColumns.map((d) => {
                      const shift = entry.shifts[d.dayKey] || "OFF";
                      const meta = WORK_SHIFT_META[shift];
                      return (
                        <td
                          key={d.dayKey}
                          className="py-2 px-1.5 text-center whitespace-nowrap"
                        >
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-slate-600 max-w-[220px]">
                      {entry.note ? (
                        <span className="line-clamp-2">{entry.note}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {canDelete && (
                        <button
                          type="button"
                          data-testid={`work-schedule-delete-${entry.userId}`}
                          onClick={() => onDeleteEntry(entry)}
                          title="Xóa đăng ký lịch làm việc"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-emerald-50/40 text-[11px] font-bold text-emerald-800">
                <td className="py-2 px-3">Nhân sự đi làm / WFH</td>
                {dayColumns.map((d) => (
                  <td key={d.dayKey} className="py-2 px-1.5 text-center">
                    {dailyWorkingCounts[d.dayKey]} người
                  </td>
                ))}
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
