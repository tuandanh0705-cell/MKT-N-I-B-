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
    label: "Tự do đăng bài",
    shortLabel: "Tự do đăng",
    badgeClass: "bg-emerald-50/70 text-emerald-700 border-emerald-200",
  },
  APPROVAL_REQUIRED: {
    label: "Chờ Admin duyệt",
    shortLabel: "Chờ duyệt",
    badgeClass: "bg-amber-50/80 text-amber-800 border-amber-200",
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

export function getGroupFreshness(group: {
  lastPostedAt: string | null;
  targetCadence: string | null;
  healthStatus: CommunityGroupHealthValue;
  postingRule: CommunityGroupRuleValue;
}): {
  tone: "fresh" | "warn" | "stale" | "neutral";
  label: string;
  daysAgo: number | null;
} {
  if (group.healthStatus === "PAUSED" || group.healthStatus === "RESTRICTED") {
    return { tone: "neutral", label: "Ngừng theo dõi", daysAgo: null };
  }
  if (group.postingRule === "COMMENT_ONLY") {
    return { tone: "neutral", label: "Đi cmt seeding", daysAgo: null };
  }
  if (!group.lastPostedAt) {
    return { tone: "warn", label: "Chưa có bài nào", daysAgo: null };
  }
  const lastMs = new Date(group.lastPostedAt).getTime();
  if (Number.isNaN(lastMs)) {
    return { tone: "neutral", label: "—", daysAgo: null };
  }
  const diffDays = Math.max(0, Math.floor((Date.now() - lastMs) / 86_400_000));
  const cadence = (group.targetCadence || "").toLowerCase();
  let maxDays = 7;
  if (cadence.includes("hằng ngày") || cadence.includes("mỗi ngày")) {
    maxDays = 2;
  } else if (cadence.includes("3 bài")) {
    maxDays = 3;
  } else if (cadence.includes("2 bài")) {
    maxDays = 4;
  } else if (cadence.includes("chiến dịch")) {
    maxDays = 14;
  }

  const label =
    diffDays === 0
      ? "Hôm nay"
      : diffDays === 1
        ? "Hôm qua"
        : `${diffDays} ngày trước`;

  if (diffDays > maxDays) {
    return { tone: "stale", label: `Quá hạn (${label})`, daysAgo: diffDays };
  }
  if (diffDays === maxDays) {
    return { tone: "warn", label: `Sắp đến hạn (${label})`, daysAgo: diffDays };
  }
  return { tone: "fresh", label, daysAgo: diffDays };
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
