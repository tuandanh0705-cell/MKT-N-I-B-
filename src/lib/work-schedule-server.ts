import { prisma } from "@/lib/prisma";
import {
  WORK_SCHEDULE_KEY_PREFIX,
  buildWorkScheduleKey,
  normalizeWorkWeekStart,
  sanitizeWeeklyShifts,
  type WeeklyShiftsMap,
  type WorkScheduleEntry,
} from "@/lib/work-schedule";

interface StoredWorkSchedulePayload {
  weekStart: string;
  userId: string;
  shifts: WeeklyShiftsMap;
  note: string;
  updatedAt: string;
}

export async function getWeeklyWorkSchedules(
  rawWeekStart: string
): Promise<WorkScheduleEntry[]> {
  const weekStart = normalizeWorkWeekStart(rawWeekStart);
  const prefix = `${WORK_SCHEDULE_KEY_PREFIX}${weekStart}:`;

  const rows = await prisma.appSetting.findMany({
    where: { key: { startsWith: prefix } },
    orderBy: { updatedAt: "desc" },
  });

  if (rows.length === 0) return [];

  const parsedPayloads: StoredWorkSchedulePayload[] = [];
  const userIds = new Set<string>();

  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value) as Partial<StoredWorkSchedulePayload>;
      const userId =
        typeof parsed.userId === "string" && parsed.userId.trim()
          ? parsed.userId.trim()
          : row.key.slice(prefix.length);
      if (!userId) continue;
      userIds.add(userId);
      parsedPayloads.push({
        weekStart,
        userId,
        shifts: sanitizeWeeklyShifts(parsed.shifts),
        note:
          typeof parsed.note === "string"
            ? parsed.note.trim().slice(0, 220)
            : "",
        updatedAt:
          typeof parsed.updatedAt === "string"
            ? parsed.updatedAt
            : row.updatedAt.toISOString(),
      });
    } catch {
      // Bỏ qua bản ghi JSON lỗi
    }
  }

  if (userIds.size === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(userIds) } },
    select: {
      id: true,
      name: true,
      title: true,
      avatarColor: true,
      pirateCharacter: true,
      departmentScope: true,
    },
  });
  const userById = new Map(users.map((u) => [u.id, u]));

  const entries: WorkScheduleEntry[] = [];
  for (const item of parsedPayloads) {
    const u = userById.get(item.userId);
    if (!u) continue;
    entries.push({
      id: buildWorkScheduleKey(weekStart, item.userId),
      weekStart: item.weekStart,
      userId: item.userId,
      shifts: item.shifts,
      note: item.note,
      updatedAt: item.updatedAt,
      user: {
        id: u.id,
        name: u.name,
        title: u.title,
        avatarColor: u.avatarColor,
        pirateCharacter: u.pirateCharacter ?? null,
        departmentScope: u.departmentScope,
      },
    });
  }

  return entries.sort((a, b) => a.user.name.localeCompare(b.user.name, "vi"));
}
