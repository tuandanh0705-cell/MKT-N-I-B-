import { prisma } from "@/lib/prisma";

export const SCHEDULE_LEAVE_LINKS_KEY = "schedule_leave_links_v1";

export const SCHEDULE_LINK_ACCENTS = [
  "amber",
  "blue",
  "emerald",
  "violet",
  "rose",
] as const;

export type ScheduleLinkAccent = (typeof SCHEDULE_LINK_ACCENTS)[number];

export interface ScheduleCustomLinkItem {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  note: string;
  accent: ScheduleLinkAccent;
}

export interface ScheduleLeaveLinks {
  compOffUrl: string;
  compOffNote: string;
  workScheduleUrl: string;
  workScheduleNote: string;
  customLinks: ScheduleCustomLinkItem[];
  updatedAt: string | null;
  updatedByName: string | null;
}

export const DEFAULT_SCHEDULE_LEAVE_LINKS: ScheduleLeaveLinks = {
  compOffUrl: "",
  compOffNote: "",
  workScheduleUrl: "",
  workScheduleNote: "",
  customLinks: [],
  updatedAt: null,
  updatedByName: null,
};

export function normalizeScheduleLinkAccent(raw: unknown): ScheduleLinkAccent {
  const val = String(raw ?? "").trim().toLowerCase();
  if ((SCHEDULE_LINK_ACCENTS as readonly string[]).includes(val)) {
    return val as ScheduleLinkAccent;
  }
  return "emerald";
}

export function normalizeExternalHttpUrl(raw: unknown): {
  ok: boolean;
  url: string;
} {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: true, url: "" };

  const candidate =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)
        ? `https://${trimmed}`
        : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, url: "" };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, url: "" };
  }
}

function sanitizeStoredCustomLinks(raw: unknown): ScheduleCustomLinkItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ScheduleCustomLinkItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = String(obj.id ?? "").trim();
    const title = String(obj.title ?? "").trim().slice(0, 80);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const urlCheck = normalizeExternalHttpUrl(obj.url);
    items.push({
      id,
      title,
      subtitle: String(obj.subtitle ?? "").trim().slice(0, 120),
      url: urlCheck.ok ? urlCheck.url : "",
      note: String(obj.note ?? "").trim().slice(0, 180),
      accent: normalizeScheduleLinkAccent(obj.accent),
    });
    if (items.length >= 20) break;
  }
  return items;
}

export async function getScheduleLeaveLinks(): Promise<ScheduleLeaveLinks> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: SCHEDULE_LEAVE_LINKS_KEY },
      select: { value: true },
    });
    if (!row?.value) return { ...DEFAULT_SCHEDULE_LEAVE_LINKS };
    const parsed = JSON.parse(row.value) as Partial<ScheduleLeaveLinks>;
    return {
      compOffUrl:
        typeof parsed.compOffUrl === "string" ? parsed.compOffUrl.trim() : "",
      compOffNote:
        typeof parsed.compOffNote === "string" ? parsed.compOffNote.trim() : "",
      workScheduleUrl:
        typeof parsed.workScheduleUrl === "string"
          ? parsed.workScheduleUrl.trim()
          : "",
      workScheduleNote:
        typeof parsed.workScheduleNote === "string"
          ? parsed.workScheduleNote.trim()
          : "",
      customLinks: sanitizeStoredCustomLinks(parsed.customLinks),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
      updatedByName:
        typeof parsed.updatedByName === "string" ? parsed.updatedByName : null,
    };
  } catch {
    return { ...DEFAULT_SCHEDULE_LEAVE_LINKS };
  }
}
