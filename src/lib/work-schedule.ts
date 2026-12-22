import { getVnWeekBoundsFromStart } from "@/lib/dates";

export const WORK_SCHEDULE_KEY_PREFIX = "work_schedule:";

export const WORK_SHIFT_VALUES = [
  "FULL_OFFICE",
  "MORNING_OFFICE",
  "AFTERNOON_OFFICE",
  "WFH",
  "OFF",
] as const;

export type WorkShiftValue = (typeof WORK_SHIFT_VALUES)[number];

export const WORK_DAY_KEYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;

export type WorkDayKey = (typeof WORK_DAY_KEYS)[number];

export const WORK_DAY_LABELS: Record<WorkDayKey, string> = {
  mon: "T2",
  tue: "T3",
  wed: "T4",
  thu: "T5",
  fri: "T6",
  sat: "T7",
  sun: "CN",
};

export const WORK_SHIFT_META: Record<
  WorkShiftValue,
  { label: string; shortLabel: string; badgeClass: string; activeClass: string }
> = {
  FULL_OFFICE: {
    label: "Cả ngày (VP)",
    shortLabel: "Cả ngày",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
    activeClass: "bg-emerald-600 text-white border-emerald-600",
  },
  MORNING_OFFICE: {
    label: "Sáng (VP)",
    shortLabel: "Sáng",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    activeClass: "bg-amber-500 text-white border-amber-500",
  },
  AFTERNOON_OFFICE: {
    label: "Chiều (VP)",
    shortLabel: "Chiều",
    badgeClass: "bg-orange-100 text-orange-800 border-orange-200",
    activeClass: "bg-orange-500 text-white border-orange-500",
  },
  WFH: {
    label: "Online (WFH)",
    shortLabel: "WFH",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
    activeClass: "bg-sky-600 text-white border-sky-600",
  },
  OFF: {
    label: "Nghỉ / Bận",
    shortLabel: "Nghỉ",
    badgeClass: "bg-slate-100 text-slate-500 border-slate-200",
    activeClass: "bg-slate-600 text-white border-slate-600",
  },
};

export type WeeklyShiftsMap = Record<WorkDayKey, WorkShiftValue>;

export const DEFAULT_WEEKLY_SHIFTS: WeeklyShiftsMap = {
  mon: "FULL_OFFICE",
  tue: "FULL_OFFICE",
  wed: "FULL_OFFICE",
  thu: "FULL_OFFICE",
  fri: "FULL_OFFICE",
  sat: "MORNING_OFFICE",
  sun: "OFF",
};

export interface WorkScheduleEntry {
  id: string;
  weekStart: string;
  userId: string;
  shifts: WeeklyShiftsMap;
  note: string;
  updatedAt: string;
  user: {
    id: string;
    name: string;
    title: string;
    avatarColor: string;
    pirateCharacter: string | null;
    departmentScope: string;
  };
}

export function normalizeWorkWeekStart(raw: string | null | undefined): string {
  return getVnWeekBoundsFromStart(String(raw ?? "")).weekStartStr;
}

export function buildWorkScheduleKey(weekStart: string, userId: string): string {
  return `${WORK_SCHEDULE_KEY_PREFIX}${weekStart}:${userId}`;
}

export function sanitizeWeeklyShifts(raw: unknown): WeeklyShiftsMap {
  const result: WeeklyShiftsMap = { ...DEFAULT_WEEKLY_SHIFTS };
  if (!raw || typeof raw !== "object") return result;
  const obj = raw as Record<string, unknown>;
  for (const dayKey of WORK_DAY_KEYS) {
    const val = String(obj[dayKey] ?? "").trim();
    if ((WORK_SHIFT_VALUES as readonly string[]).includes(val)) {
      result[dayKey] = val as WorkShiftValue;
    }
  }
  return result;
}
