export type CommunityGroupTypeValue = "FB_ADMIN" | "FB_SEEDING" | "ZALO";
export type CommunityGroupHealthValue =
  | "HEALTHY"
  | "WATCH"
  | "RESTRICTED"
  | "PAUSED";
export type CommunityGroupRuleValue =
  | "OPEN"
  | "APPROVAL_REQUIRED"
  | "COMMENT_ONLY"
  | "ADMIN_ONLY";
export type GroupDispatchStatusValue =
  | "PENDING"
  | "WAITING_APPROVAL"
  | "PUBLISHED"
  | "REJECTED";

export interface GroupPicSummary {
  id: string;
  name: string;
  avatarColor: string;
  pirateCharacter?: string | null;
}

export interface CommunityGroupStats {
  totalDispatches: number;
  pendingDispatches: number;
  waitingDispatches: number;
  publishedDispatches: number;
  rejectedDispatches: number;
  totalComments: number;
}

export interface CommunityGroupItem {
  id: string;
  name: string;
  url: string | null;
  groupType: CommunityGroupTypeValue;
  category: string | null;
  memberCount: number;
  postingRule: CommunityGroupRuleValue;
  healthStatus: CommunityGroupHealthValue;
  targetCadence: string | null;
  ruleNote: string | null;
  zaloGroupId: string | null;
  picId: string | null;
  pic: GroupPicSummary | null;
  lastPostedAt: string | null;
  createdAt: string;
  updatedAt: string;
  projectCount: number;
  stats: CommunityGroupStats;
}

export interface GroupDispatchDeliverable {
  id: string;
  kind: string;
  label: string;
  url: string;
  source: "POST_ASSET" | "MEDIA_ORDER";
}

export interface GroupDispatchTaskSummary {
  id: string;
  code: string;
  title: string;
  caption: string | null;
  status: string;
  postFormat: string | null;
  contentAngle: string | null;
  deliverables: GroupDispatchDeliverable[];
}

export interface GroupDispatchItem {
  id: string;
  projectId: string;
  groupId: string;
  taskId: string | null;
  customTitle: string | null;
  customContent: string | null;
  status: GroupDispatchStatusValue;
  publishedUrl: string | null;
  proofImageUrl: string | null;
  accountUsed: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  picId: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  group: {
    id: string;
    name: string;
    url: string | null;
    groupType: CommunityGroupTypeValue;
    category: string | null;
    postingRule: CommunityGroupRuleValue;
    healthStatus: CommunityGroupHealthValue;
    ruleNote: string | null;
    memberCount: number;
  };
  pic: GroupPicSummary | null;
  task: GroupDispatchTaskSummary | null;
}

export interface GroupCommentLogItem {
  id: string;
  projectId: string;
  groupId: string;
  taskId: string | null;
  commentCount: number;
  targetPostUrl: string | null;
  accountUsed: string | null;
  note: string | null;
  loggedDate: string;
  picId: string | null;
  createdAt: string;
  group: {
    id: string;
    name: string;
    url: string | null;
    groupType: CommunityGroupTypeValue;
    category: string | null;
  };
  pic: GroupPicSummary | null;
  task: {
    id: string;
    code: string;
    title: string;
  } | null;
}

export interface GroupSeedingBundle {
  projectGroups: CommunityGroupItem[];
  sharedGroups: CommunityGroupItem[];
  dispatches: GroupDispatchItem[];
  commentLogs: GroupCommentLogItem[];
  commentTemplatesByColumn?: Record<string, string[]>;
}

export const GROUP_TYPE_META: Record<
  CommunityGroupTypeValue,
  {
    label: string;
    shortLabel: string;
    platformIcon: string;
    badgeClass: string;
    pillActiveClass: string;
    description: string;
  }
> = {
  FB_ADMIN: {
    label: "FB Group Admin",
    shortLabel: "FB Admin",
    platformIcon: "Facebook",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    pillActiveClass: "bg-[#1877F2] text-white border-[#1877F2]",
    description: "Group mình sở hữu / làm QTV — giữ tương tác đều",
  },
  FB_SEEDING: {
    label: "FB Group Seeding",
    shortLabel: "FB Seeding",
    platformIcon: "Group",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    pillActiveClass: "bg-violet-600 text-white border-violet-600",
    description: "Group ngoài để đăng bài seeding & đi cmt kéo thảo luận",
  },
  ZALO: {
    label: "Group Zalo",
    shortLabel: "Zalo",
    platformIcon: "Zalo",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    pillActiveClass: "bg-[#0068FF] text-white border-[#0068FF]",
    description: "Nhóm Zalo cộng đồng / khách hàng — chủ yếu đăng bài",
  },
};

export const GROUP_HEALTH_META: Record<
  CommunityGroupHealthValue,
  {
    label: string;
    shortLabel: string;
    dotClass: string;
    badgeClass: string;
  }
> = {
  HEALTHY: {
    label: "Hoạt động tốt",
    shortLabel: "Tốt",
    dotClass: "bg-emerald-500",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  WATCH: {
    label: "Duyệt khó / Bóp reach",
    shortLabel: "Duyệt khó",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  RESTRICTED: {
    label: "Bị chặn / Khóa chat",
    shortLabel: "Bị chặn",
    dotClass: "bg-rose-500",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  PAUSED: {
    label: "Tạm dừng",
    shortLabel: "Tạm dừng",
    dotClass: "bg-slate-400",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export const GROUP_RULE_META: Record<
  CommunityGroupRuleValue,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  OPEN: {
    label: "Đăng luôn (Tự do đăng)",
    shortLabel: "Đăng luôn",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  APPROVAL_REQUIRED: {
    label: "Chờ Admin duyệt",
    shortLabel: "Chờ duyệt",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  COMMENT_ONLY: {
    label: "Chỉ đi cmt seeding",
    shortLabel: "Chỉ đi cmt",
    badgeClass: "bg-violet-50/80 text-violet-700 border-violet-200",
  },
  ADMIN_ONLY: {
    label: "Chỉ Admin nhắn (Zalo)",
    shortLabel: "Chỉ Admin nhắn",
    badgeClass: "bg-rose-50/80 text-rose-700 border-rose-200",
  },
};

export const DISPATCH_STATUS_META: Record<
  GroupDispatchStatusValue,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  PENDING: {
    label: "Chưa đăng",
    shortLabel: "Chưa đăng",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-400",
  },
  WAITING_APPROVAL: {
    label: "Chờ Admin duyệt",
    shortLabel: "Chờ duyệt",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  PUBLISHED: {
    label: "Đã lên bài",
    shortLabel: "Đã lên bài",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  REJECTED: {
    label: "Bị từ chối / Xóa",
    shortLabel: "Từ chối / Xóa",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
};

export const DEFAULT_GROUP_CADENCES = [
  "Hằng ngày",
  "3 bài / tuần",
  "2 bài / tuần",
  "1 bài / tuần",
  "Theo chiến dịch",
] as const;

export const SAMPLE_COMMUNITY_GROUPS: Array<{
  name: string;
  url: string;
  groupType: CommunityGroupTypeValue;
  category: string;
  memberCount: number;
  postingRule: CommunityGroupRuleValue;
  healthStatus: CommunityGroupHealthValue;
  targetCadence: string;
  ruleNote: string;
}> = [
  {
    name: "Cộng Đồng Chủ Shop Thực Chiến (Admin)",
    url: "https://facebook.com/groups/cong-dong-chu-shop-demo",
    groupType: "FB_ADMIN",
    category: "Kinh doanh online",
    memberCount: 28500,
    postingRule: "OPEN",
    healthStatus: "HEALTHY",
    targetCadence: "Hằng ngày",
    ruleNote: "Group của team làm QTV, ưu tiên bài chia sẻ case & hỏi đáp giữ tương tác",
  },
  {
    name: "Hội Bán Hàng Shopee / TikTok Shop Toàn Quốc",
    url: "https://facebook.com/groups/ban-hang-san-demo",
    groupType: "FB_SEEDING",
    category: "Sàn TMĐT",
    memberCount: 94000,
    postingRule: "APPROVAL_REQUIRED",
    healthStatus: "HEALTHY",
    targetCadence: "3 bài / tuần",
    ruleNote: "Không chèn link bán hàng lộ trong bài, kéo về comment hoặc inbox",
  },
  {
    name: "Nhóm Zalo Chia Sẻ Tài Nguyên & Kèo Livestreams",
    url: "https://zalo.me/g/nhom-zalo-demo",
    groupType: "ZALO",
    category: "Livestream & AI",
    memberCount: 860,
    postingRule: "OPEN",
    healthStatus: "HEALTHY",
    targetCadence: "2 bài / tuần",
    ruleNote: "Đăng khung 9h30 hoặc 20h00, gửi kèm ảnh vuông ngắn gọn",
  },
];

export function normalizeExternalUrl(raw?: string | null): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(trimmed)
      ? `https://${trimmed}`
      : null;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatMemberCount(count?: number | null): string {
  const n = Number(count ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return n.toLocaleString("vi-VN");
}

export function parseMemberCountText(raw?: string | null): number {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!s) return 0;
  const mMatch = s.match(/^(\d+(?:[.,]\d+)?)m$/);
  if (mMatch) {
    return Math.round(Number(mMatch[1].replace(",", ".")) * 1_000_000);
  }
  const kMatch = s.match(/^(\d+(?:[.,]\d+)?)k$/);
  if (kMatch) {
    return Math.round(Number(kMatch[1].replace(",", ".")) * 1_000);
  }
  const digits = s.replace(/[^\d]/g, "");
  return digits ? Math.min(99_999_999, Number(digits)) : 0;
}

export interface ParsedBulkGroupRow {
  name: string;
  url: string | null;
  groupType: CommunityGroupTypeValue;
  category: string | null;
  memberCount: number;
  postingRule: CommunityGroupRuleValue;
  ruleNote: string | null;
}

function inferGroupType(
  rawType: string,
  url: string | null,
  name: string,
  fallback: CommunityGroupTypeValue
): CommunityGroupTypeValue {
  const combined = `${rawType} ${url || ""} ${name}`.toLowerCase();
  if (combined.includes("zalo")) return "ZALO";
  if (
    rawType.toLowerCase().includes("admin") ||
    rawType.toLowerCase().includes("qtv") ||
    rawType.toLowerCase().includes("sở hữu") ||
    name.toLowerCase().includes("(admin)")
  ) {
    return "FB_ADMIN";
  }
  if (
    rawType.toLowerCase().includes("seeding") ||
    rawType.toLowerCase().includes("rải")
  ) {
    return "FB_SEEDING";
  }
  return fallback;
}

function inferPostingRule(
  rawRule: string,
  groupType: CommunityGroupTypeValue
): CommunityGroupRuleValue {
  const s = rawRule.toLowerCase();
  if (s.includes("cmt") || s.includes("comment") || s.includes("bình luận")) {
    return "COMMENT_ONLY";
  }
  if (s.includes("chỉ admin") || s.includes("khóa chat") || s.includes("trưởng nhóm")) {
    return "ADMIN_ONLY";
  }
  if (s.includes("duyệt") || s.includes("approval")) {
    return "APPROVAL_REQUIRED";
  }
  if (groupType === "FB_SEEDING" && s.includes("khó")) {
    return "APPROVAL_REQUIRED";
  }
  return "OPEN";
}

/**
 * Parse danh sách group dán từ Excel / Google Sheet (phân tách bằng Tab, | hoặc ;).
 * Hỗ trợ thứ tự linh hoạt: Tên Group | Link | Loại (FB Admin/FB Seeding/Zalo) | Ngành | Quy mô | Quy chế | Ghi chú
 */
export function parseBulkGroupsText(
  raw: string,
  fallbackType: CommunityGroupTypeValue = "FB_SEEDING"
): ParsedBulkGroupRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ParsedBulkGroupRow[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sep = line.includes("\t")
      ? "\t"
      : line.includes("|")
        ? "|"
        : line.includes(";")
          ? ";"
          : null;
    const cols = (sep ? line.split(sep) : [line]).map((c) => c.trim());

    // Bỏ qua dòng tiêu đề bảng Excel nếu có
    const firstLower = (cols[0] || "").toLowerCase();
    if (
      i === 0 &&
      (firstLower === "tên group" ||
        firstLower === "tên nhóm" ||
        firstLower === "group" ||
        firstLower === "stt")
    ) {
      continue;
    }

    // Nếu cột 0 là số STT ("1", "2"...) và có ít nhất 2 cột, dịch sang phải 1 cột
    const shifted =
      cols.length >= 2 && /^\d+$/.test(cols[0]) ? cols.slice(1) : cols;

    let name = shifted[0] || "";
    let url: string | null = null;
    const rest: string[] = [];

    for (let c = 1; c < shifted.length; c++) {
      const val = shifted[c];
      if (!val) continue;
      if (
        !url &&
        (/^(https?:\/\/|fb\.com|facebook\.com|www\.facebook\.com|zalo\.me)/i.test(
          val
        ) ||
          val.includes("facebook.com/groups") ||
          val.includes("zalo.me/"))
      ) {
        url = normalizeExternalUrl(val);
      } else {
        rest.push(val);
      }
    }

    // Trường hợp user chỉ dán mỗi link trên 1 dòng
    if (
      !url &&
      /^(https?:\/\/|fb\.com|facebook\.com|www\.facebook\.com|zalo\.me)/i.test(
        name
      )
    ) {
      url = normalizeExternalUrl(name);
      name = name
        .replace(/^https?:\/\/(www\.)?/i, "")
        .replace(/\/$/, "")
        .slice(0, 80);
    }

    name = name.trim();
    if (!name) continue;

    let rawType = "";
    let category: string | null = null;
    let memberCount = 0;
    let rawRule = "";
    const noteParts: string[] = [];

    for (const token of rest) {
      const lower = token.toLowerCase();
      if (
        !rawType &&
        (lower.includes("fb admin") ||
          lower.includes("fb seeding") ||
          lower === "admin" ||
          lower === "seeding" ||
          lower === "zalo" ||
          lower.includes("group zalo") ||
          lower.includes("nhóm zalo"))
      ) {
        rawType = token;
      } else if (
        memberCount === 0 &&
        /^\d+(?:[.,]\d+)?\s*[km]?$/i.test(token.replace(/\./g, ""))
      ) {
        memberCount = parseMemberCountText(token);
      } else if (
        !rawRule &&
        (lower.includes("duyệt") ||
          lower.includes("tự do") ||
          lower.includes("chỉ cmt") ||
          lower.includes("chỉ đi cmt") ||
          lower.includes("chỉ admin"))
      ) {
        rawRule = token;
      } else if (!category) {
        category = token.slice(0, 60);
      } else {
        noteParts.push(token);
      }
    }

    const groupType = inferGroupType(rawType, url, name, fallbackType);
    const postingRule = inferPostingRule(rawRule, groupType);
    const dedupeKey = (url || `${groupType}:${name}`).toLowerCase();
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    out.push({
      name: name.slice(0, 160),
      url,
      groupType,
      category,
      memberCount,
      postingRule,
      ruleNote: noteParts.length > 0 ? noteParts.join(" • ").slice(0, 300) : null,
    });
  }

  return out;
}

/* ============================================================================
 * Tiện ích cho người đi Seeding:
 * 1. Tính tần suất lần cuối đăng vào Group (tránh spam bị kick / khóa nick)
 * 2. Tách link ngoài khỏi bài viết để đẩy xuống bình luận đầu tiên
 * 3. Gợi ý biến thể mở bài chống spam (fallback tức thì khi không bật Gemini AI)
 * ========================================================================== */

export type GroupRecencyLevel = "TODAY" | "YESTERDAY" | "RECENT" | "SAFE" | "NEVER";

export interface GroupPostRecencyInfo {
  level: GroupRecencyLevel;
  daysAgo: number | null;
  label: string;
  badgeClass: string;
  tooltip: string;
  warnText: string | null;
}

function toVnYmd(isoOrDate: string | Date): string | null {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return y && m && day ? `${y}-${m}-${day}` : null;
}

function diffYmdDays(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function formatGroupPostRecency(
  lastPostedAt: string | null | undefined,
  todayYmd?: string
): GroupPostRecencyInfo {
  if (!lastPostedAt) {
    return {
      level: "NEVER",
      daysAgo: null,
      label: "Chưa đăng",
      badgeClass: "bg-slate-50 text-slate-400 border-slate-200/80",
      tooltip: "Chưa có lượt đăng bài nào vào group này",
      warnText: null,
    };
  }
  const postedYmd = toVnYmd(lastPostedAt);
  const refToday = todayYmd || toVnYmd(new Date()) || "";
  if (!postedYmd || !refToday) {
    return {
      level: "NEVER",
      daysAgo: null,
      label: "Chưa rõ",
      badgeClass: "bg-slate-50 text-slate-400 border-slate-200/80",
      tooltip: "Chưa xác định lần cuối đăng",
      warnText: null,
    };
  }

  const days = Math.max(0, diffYmdDays(postedYmd, refToday));
  if (days === 0) {
    return {
      level: "TODAY",
      daysAgo: 0,
      label: "Đăng hôm nay",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
      tooltip: `Vừa đăng/gửi bài hôm nay (${postedYmd}) — cân nhắc giãn cách để tránh spam`,
      warnText:
        "Group này vừa đăng/gửi bài hôm nay — nên giãn cách thời gian hoặc đổi nick khác để tránh bị Admin đánh dấu spam.",
    };
  }
  if (days === 1) {
    return {
      level: "YESTERDAY",
      daysAgo: 1,
      label: "Hôm qua",
      badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
      tooltip: `Lần cuối đăng bài: hôm qua (${postedYmd})`,
      warnText: null,
    };
  }
  if (days <= 6) {
    return {
      level: "RECENT",
      daysAgo: days,
      label: `${days} ngày trước`,
      badgeClass: "bg-slate-50 text-slate-600 border-slate-200",
      tooltip: `Lần cuối đăng bài cách đây ${days} ngày (${postedYmd})`,
      warnText: null,
    };
  }
  return {
    level: "SAFE",
    daysAgo: days,
    label: `${days} ngày trước`,
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    tooltip: `Đã ${days} ngày chưa đăng lại (${postedYmd}) — tần suất an toàn`,
    warnText: null,
  };
}

const EXTERNAL_URL_REGEX = /https?:\/\/[^\s<>()]+/gi;

export function extractExternalLinksFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(EXTERNAL_URL_REGEX) ?? [];
  return Array.from(
    new Set(matches.map((u) => u.replace(/[.,;:!?)\]]+$/, "").trim()).filter(Boolean))
  );
}

export function stripExternalLinksForComment(text: string): {
  cleanedText: string;
  extractedLinks: string[];
} {
  const extractedLinks = extractExternalLinksFromText(text);
  if (extractedLinks.length === 0) {
    return { cleanedText: text, extractedLinks: [] };
  }
  let cleaned = text;
  for (const link of extractedLinks) {
    cleaned = cleaned.split(link).join("");
  }
  // Dọn khoảng trắng / dòng trống dư do cắt link
  cleaned = cleaned
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const footerNote = "(Link chi tiết mình để ở bình luận đầu tiên cho gọn bài nhé 👇)";
  if (!cleaned.includes("bình luận đầu tiên")) {
    cleaned = cleaned ? `${cleaned}\n\n${footerNote}` : footerNote;
  }
  return { cleanedText: cleaned, extractedLinks };
}

export type SeedingOpenerTone =
  | "DISCUSSION"
  | "EXPERIENCE"
  | "REVIEW"
  | "PROBLEM";

export const SEEDING_OPENER_TONES: Array<{
  id: SeedingOpenerTone;
  emoji: string;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    id: "DISCUSSION",
    emoji: "💬",
    label: "Hỏi đáp thảo luận",
    shortLabel: "Hỏi đáp",
    hint: "Mở đầu như thành viên hỏi kinh nghiệm anh em trong group",
  },
  {
    id: "EXPERIENCE",
    emoji: "💡",
    label: "Chia sẻ kinh nghiệm",
    shortLabel: "Chia sẻ thật",
    hint: "Giọng chia sẻ đúc kết thực chiến, không mùi quảng cáo",
  },
  {
    id: "REVIEW",
    emoji: "⭐",
    label: "Review chân thực",
    shortLabel: "Review",
    hint: "Góc nhìn người dùng trải nghiệm thật, dễ kích thích comment",
  },
  {
    id: "PROBLEM",
    emoji: "🔥",
    label: "Bóc tách vấn đề",
    shortLabel: "Nỗi đau",
    hint: "Đi thẳng vào lỗi/nỗi đau hay gặp rồi mở ra giải pháp",
  },
];

const FALLBACK_OPENERS: Record<SeedingOpenerTone, string[]> = {
  DISCUSSION: [
    "Các bác trong nhóm cho em hỏi chút, dạo này mọi người xử lý vụ này thế nào ạ? Em có tổng hợp lại mấy ý chính bên dưới, anh em xem có chuẩn không nhé 👇",
    "Xin phép cả nhà cho em hỏi góc nhìn thực tế chút ạ! Gần đây bên em gặp đúng ca này, em ghi lại vài điểm cốt lõi để anh em cùng bàn luận:",
    "Anh chị em trong group có ai đang gặp tình huống tương tự không ạ? Em gom nhanh lại mấy kinh nghiệm thực chiến để mọi người cùng góp ý thêm nhé:",
  ],
  EXPERIENCE: [
    "Chia sẻ nhanh ít kinh nghiệm thực chiến bên em vừa rút ra tuần này cho anh em đỡ mất học phí ạ 👇",
    "Lâu lâu lên bài chia sẻ thật cùng mọi người trong nhóm — mấy gạch đầu dòng dưới đây bên em áp dụng trực tiếp thấy hiệu quả rõ rệt luôn:",
    "Gửi anh em trong group bộ ghi chú thực tế bên em vừa đúc kết lại sau khi test nhiều phương án, ai cần cứ lưu về dùng dần nhé:",
  ],
  REVIEW: [
    "Review thật sau thời gian trực tiếp trải nghiệm cho anh em trong group nào đang phân vân nhé 👇",
    "Thấy nhiều bác trong nhóm hỏi quá nên em lên luôn bài review thẳng thắn góc nhìn người dùng thật, ưu nhược điểm rõ ràng bên dưới ạ:",
    "Chia sẻ cảm nhận thực tế không màu mè sau khi tự tay test kỹ — bác nào đang tìm hiểu nhớ đọc kỹ mấy điểm này trước khi quyết định nhé:",
  ],
  PROBLEM: [
    "Nhiều anh em làm mãi vẫn không ra kết quả là vì dính đúng mấy lỗi kinh điển dưới đây đấy ạ 👇",
    "Thẳng thắn mà nói, 80% ca làm bị hụt đều vướng đúng khúc này — em tóm gọn lại để mọi người soi nhanh xem mình có đang mắc phải không nhé:",
    "Trước đây bên em cũng loay hoay mãi không hiểu sao tốn công mà không hiệu quả, cho tới khi phát hiện ra mấy điểm mấu chốt bên dưới:",
  ],
};

const FALLBACK_CLOSERS: Record<SeedingOpenerTone, string[]> = {
  DISCUSSION: [
    "Anh em trong nhóm có cách nào hay hơn thì comment chia sẻ thêm bên dưới cho mọi người học hỏi với nhé!",
    "Các bác thấy điểm nào đáng lưu ý nhất? Để lại góc nhìn bên dưới cùng trao đổi ạ 👇",
  ],
  EXPERIENCE: [
    "Ai cần thêm chi tiết hay mẫu làm sẵn cứ bình luận bên dưới, rảnh em gửi thêm cho nhé!",
    "Chúc anh em áp dụng hiệu quả, có thắc mắc khúc nào cứ hỏi ngay dưới comment ạ.",
  ],
  REVIEW: [
    "Bác nào đã dùng thử rồi cho em xin thêm đánh giá thực tế ở bình luận với nhé!",
    "Mọi người cần hỏi kỹ thêm chỗ nào cứ comment bên dưới, em biết gì trả lời thật đó ạ.",
  ],
  PROBLEM: [
    "Bác nào cũng đang kẹt đúng đoạn này thì chấm nhẹ bên dưới, anh em cùng gỡ rối nhé!",
    "Hi vọng bài viết giúp mọi người né được mấy lỗi tốn thời gian này — có case thực tế cứ comment trao đổi thêm ạ.",
  ],
};

/**
 * Tạo biến thể mở bài & câu kết tự nhiên ngay lập tức (luôn chạy mượt dù không có Gemini API Key).
 */
export function buildFallbackSeedingVariation(
  originalText: string,
  tone: SeedingOpenerTone,
  variantIndex = 0
): string {
  const clean = originalText.trim();
  const openers = FALLBACK_OPENERS[tone] ?? FALLBACK_OPENERS.DISCUSSION;
  const closers = FALLBACK_CLOSERS[tone] ?? FALLBACK_CLOSERS.DISCUSSION;
  const idx = Math.abs(Math.floor(variantIndex));
  const opener = openers[idx % openers.length];
  const closer = closers[idx % closers.length];

  if (!clean) {
    return `${opener}\n\n${closer}`;
  }

  // Nếu bài đã có mở bài mẫu của lần spin trước -> thay thế đoạn mở & đoạn kết cũ thay vì chồng lớp
  const allKnownOpeners = Object.values(FALLBACK_OPENERS).flat();
  const allKnownClosers = Object.values(FALLBACK_CLOSERS).flat();
  const paragraphs = clean.split(/\n{2,}/);
  if (
    paragraphs.length > 1 &&
    allKnownOpeners.includes(paragraphs[0].trim())
  ) {
    paragraphs.shift();
  }
  if (
    paragraphs.length > 1 &&
    allKnownClosers.includes(paragraphs[paragraphs.length - 1].trim())
  ) {
    paragraphs.pop();
  }

  const coreBody = paragraphs.join("\n\n").trim();
  return `${opener}\n\n${coreBody}\n\n${closer}`;
}
