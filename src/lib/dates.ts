const VN_TZ = "Asia/Ho_Chi_Minh";

// Khởi tạo sẵn các Intl formatter dùng chung toàn app (tránh cấp phát lại Intl trên mỗi dòng/thẻ việc)
const VN_DATE_ISO_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: VN_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const VN_TIME_24H_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: VN_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const VN_DATE_TIME_DISPLAY_FMT = new Intl.DateTimeFormat("vi-VN", {
  timeZone: VN_TZ,
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const VN_DATE_DISPLAY_FMT = new Intl.DateTimeFormat("vi-VN", {
  timeZone: VN_TZ,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const VN_DATETIME_LOCAL_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: VN_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const VND_NUMBER_FMT = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

/** Trả về chuỗi YYYY-MM-DD theo múi giờ Việt Nam (UTC+7). */
export function getVnDateString(date: Date = new Date()): string {
  const parts = VN_DATE_ISO_FMT.formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/** Trả về chuỗi HH:mm (24h) theo múi giờ Việt Nam (UTC+7). */
export function getVnTimeString(
  date: Date | string | null | undefined,
  fallback = "09:00"
): string {
  if (!date) return fallback;
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return fallback;
  const parts = VN_TIME_24H_FMT.formatToParts(d);
  const rawHour = parts.find((p) => p.type === "hour")?.value ?? "09";
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

/** Trả về giờ (0-23), phút (0-59) và thứ trong tuần (0=CN..6=T7) theo giờ VN. */
export function getVnClock(date: Date = new Date()) {
  const vnString = date.toLocaleString("en-US", { timeZone: VN_TZ });
  const vnDate = new Date(vnString);
  return {
    hour: vnDate.getHours(),
    minute: vnDate.getMinutes(),
    dayOfWeek: vnDate.getDay(), // 0 = Sun, 5 = Fri, 6 = Sat
    dateStr: getVnDateString(date),
  };
}

/** Trả về khoảng thời gian đầu ngày -> cuối ngày (UTC) tương ứng 1 ngày tại VN. */
export function getVnDayBounds(dateInput: Date | string = new Date()): {
  start: Date;
  end: Date;
  dateStr: string;
} {
  const dateStr =
    typeof dateInput === "string" ? dateInput.slice(0, 10) : getVnDateString(dateInput);
  const start = new Date(`${dateStr}T00:00:00+07:00`);
  const end = new Date(`${dateStr}T23:59:59.999+07:00`);
  return { start, end, dateStr };
}

/** Trả về Thứ 2 đầu tuần và Chủ Nhật cuối tuần (theo giờ VN). */
export function getVnWeekBounds(refDate: Date = new Date()): {
  weekStart: Date;
  weekEnd: Date;
  weekStartStr: string;
  weekEndStr: string;
} {
  const dateStr = getVnDateString(refDate);
  const anchor = new Date(`${dateStr}T12:00:00+07:00`);
  const day = anchor.getUTCDay(); // close enough since anchored at 12:00+07:00 = 05:00 UTC same day
  const diffToMonday = day === 0 ? -6 : 1 - day;

  const monday = new Date(anchor);
  monday.setUTCDate(anchor.getUTCDate() + diffToMonday);
  const mondayStr = getVnDateString(monday);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const sundayStr = getVnDateString(sunday);

  return {
    weekStart: new Date(`${mondayStr}T00:00:00+07:00`),
    weekEnd: new Date(`${sundayStr}T23:59:59.999+07:00`),
    weekStartStr: mondayStr,
    weekEndStr: sundayStr,
  };
}

/** Kiểm tra đơn đặt gấp theo quy định: nội bộ < 48h, phòng ban ngoài < 7 ngày. */
export function evaluateOrderTiming(
  dueAt: Date | null | undefined,
  isOutsideDepartment: boolean
): {
  isRushOrder: boolean;
  fallsOnWeekend: boolean;
  warningMessage: string | null;
} {
  if (!dueAt || Number.isNaN(dueAt.getTime())) {
    return { isRushOrder: false, fallsOnWeekend: false, warningMessage: null };
  }

  const now = new Date();
  const diffHours = (dueAt.getTime() - now.getTime()) / (1000 * 60 * 60);
  const requiredHours = isOutsideDepartment ? 7 * 24 : 48;
  const isRushOrder = diffHours < requiredHours;

  const { dayOfWeek } = getVnClock(dueAt);
  const fallsOnWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  const reasons: string[] = [];
  if (isRushOrder) {
    reasons.push(
      isOutsideDepartment
        ? "Order phòng ban ngoài đặt gấp dưới 7 ngày"
        : "Order nội bộ đặt gấp dưới 2 ngày (48h)"
    );
  }
  if (fallsOnWeekend) {
    reasons.push("Deadline rơi vào cuối tuần (T7/CN - Media nghỉ)");
  }

  return {
    isRushOrder,
    fallsOnWeekend,
    warningMessage: reasons.length > 0 ? reasons.join(" • ") : null,
  };
}

export function formatVnDateTime(date: Date | string | null | undefined): string {
  if (!date) return "Chưa đặt";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "Chưa đặt";
  return VN_DATE_TIME_DISPLAY_FMT.format(d);
}

export function formatVnDate(date: Date | string | null | undefined): string {
  if (!date) return "Chưa đặt";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "Chưa đặt";
  return VN_DATE_DISPLAY_FMT.format(d);
}

export function formatVnd(amount: number): string {
  return VND_NUMBER_FMT.format(amount);
}

/** Chuyển Date sang chuỗi YYYY-MM-DDTHH:mm theo giờ VN để gắn vào input datetime-local. */
export function toVnDateTimeLocalValue(
  date: Date | string | null | undefined
): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  const parts = VN_DATETIME_LOCAL_FMT.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hr = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hr}:${get("minute")}`;
}

export function getPresetDateTimeLocal(
  daysOffset: number,
  hour: number,
  minute = 0
): string {
  const now = new Date();
  const target = new Date(now.getTime() + daysOffset * 24 * 60 * 60 * 1000);
  const dateStr = getVnDateString(target);
  return `${dateStr}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Trả về mốc datetime-local (giờ VN) luôn đạt chuẩn D-7:
 * tối thiểu đủ >= 7 ngày (168h) kể từ hiện tại và tự tránh T7/CN.
 */
export function getCompliantD7DateTimeLocal(
  hour = 17,
  minute = 30
): string {
  const minTime = Date.now() + 7 * 24 * 60 * 60 * 1000 + 30 * 60 * 1000;
  for (let offset = 7; offset <= 12; offset++) {
    const candidateStr = getPresetDateTimeLocal(offset, hour, minute);
    const iso = parseVnDateTimeLocalToIso(candidateStr);
    if (!iso) continue;
    const d = new Date(iso);
    if (d.getTime() < minTime) continue;
    const { dayOfWeek } = getVnClock(d);
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;
    return candidateStr;
  }
  return getPresetDateTimeLocal(8, hour, minute);
}

export function getVnMonthKey(date: Date = new Date()): string {
  return getVnDateString(date).slice(0, 7);
}

export function getVnMonthBounds(monthKey?: string): {
  monthKey: string;
  monthStart: Date;
  monthEnd: Date;
  monthStartStr: string;
  monthEndStr: string;
} {
  let safeKey = getVnMonthKey();
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    const [, mStrCheck] = monthKey.split("-");
    const mNum = Number(mStrCheck);
    if (mNum >= 1 && mNum <= 12) {
      safeKey = monthKey;
    }
  }
  const [yStr, mStr] = safeKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr); // 1..12
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStartStr = `${safeKey}-01`;
  const monthEndStr = `${safeKey}-${String(lastDay).padStart(2, "0")}`;
  return {
    monthKey: safeKey,
    monthStart: new Date(`${monthStartStr}T00:00:00+07:00`),
    monthEnd: new Date(`${monthEndStr}T23:59:59.999+07:00`),
    monthStartStr,
    monthEndStr,
  };
}

export function getVnWeekBoundsFromStart(weekStartStr: string) {
  const cleaned = String(weekStartStr || "").slice(0, 10);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(cleaned)
    ? new Date(`${cleaned}T12:00:00+07:00`)
    : new Date();
  return getVnWeekBounds(Number.isNaN(anchor.getTime()) ? new Date() : anchor);
}

export function shiftVnWeekStart(weekStartStr: string, deltaWeeks: number): string {
  const anchor = new Date(`${weekStartStr.slice(0, 10)}T12:00:00+07:00`);
  anchor.setUTCDate(anchor.getUTCDate() + deltaWeeks * 7);
  return getVnWeekBounds(anchor).weekStartStr;
}

/**
 * Parse chuỗi datetime-local (`YYYY-MM-DDTHH:mm` hoặc `YYYY-MM-DDTHH:mm:ss`) theo múi giờ Việt Nam (+07:00)
 * và trả về ISO string chuẩn UTC, không phụ thuộc múi giờ máy người dùng.
 */
export function parseVnDateTimeLocalToIso(
  value: string | null | undefined
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}:00+07:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}+07:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Thay đổi phần ngày (YYYY-MM-DD) nhưng giữ nguyên giờ:phút (HH:mm) theo giờ VN của mốc cũ nếu có.
 */
export function replaceVnDatePreservingTime(
  newDateStr: string | null | undefined,
  existingIso: Date | string | null | undefined,
  fallbackTime = "17:00"
): string | null {
  if (!newDateStr || !newDateStr.trim()) return null;
  const timePart = existingIso
    ? getVnTimeString(existingIso, fallbackTime)
    : fallbackTime;
  const d = new Date(`${newDateStr.trim()}T${timePart}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const VN_WEEKDAY_FULL = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
] as const;

/** Trả về chuỗi `dd/MM/yyyy` đồng nhất giữa SSR và trình duyệt (UTC+7). */
export function formatVnFullDate(
  dateInput: Date | string | null | undefined
): string {
  if (!dateInput) return "";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "";
  const [y, m, day] = getVnDateString(d).split("-");
  return `${day}/${m}/${y}`;
}

/** Trả về chuỗi `HH:mm · dd/MM/yyyy` (UTC+7) cho từng tin nhắn chat/feedback. */
export function formatVnChatDateTime(
  dateInput: Date | string | null | undefined
): string {
  if (!dateInput) return "";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "";
  const time = getVnTimeString(d, "00:00");
  const date = formatVnFullDate(d);
  return `${time} · ${date}`;
}

/** Trả về nhãn mốc chia ngày trong luồng chat (vd: "Hôm nay, 21/12/2026", "Thứ 5, 03/12/2026"). */
export function formatVnChatDateDivider(
  dateInput: Date | string | null | undefined,
  now: Date = new Date()
): string {
  if (!dateInput) return "";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "";
  const dateKey = getVnDateString(d);
  const todayKey = getVnDateString(now);
  const fullDate = formatVnFullDate(d);

  if (dateKey === todayKey) {
    return `Hôm nay, ${fullDate}`;
  }

  const todayAnchor = new Date(`${todayKey}T12:00:00+07:00`);
  todayAnchor.setUTCDate(todayAnchor.getUTCDate() - 1);
  if (dateKey === getVnDateString(todayAnchor)) {
    return `Hôm qua, ${fullDate}`;
  }

  const anchor = new Date(`${dateKey}T12:00:00+07:00`);
  const weekday = VN_WEEKDAY_FULL[anchor.getUTCDay()] ?? "";
  return weekday ? `${weekday}, ${fullDate}` : fullDate;
}
