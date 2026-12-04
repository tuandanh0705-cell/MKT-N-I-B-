import {
  createDefaultShootScript,
  createEmptyShootScriptRow,
  type MediaBriefItem,
  type ShootScriptBrief,
} from "@/lib/media-brief";
import type { TaskItem } from "@/types/crm";

export type ProjectChannelKey =
  | "FACEBOOK"
  | "TIKTOK"
  | "GROUP_SEEDING"
  | "YOUTUBE"
  | "INSTAGRAM"
  | "THREADS"
  | "WEBSITE";

export const ALL_PROJECT_CHANNELS: ProjectChannelKey[] = [
  "FACEBOOK",
  "TIKTOK",
  "GROUP_SEEDING",
  "YOUTUBE",
  "INSTAGRAM",
  "THREADS",
  "WEBSITE",
];

export const DEFAULT_ENABLED_CHANNELS: ProjectChannelKey[] = [
  "FACEBOOK",
  "TIKTOK",
];

export interface ProjectChannelMeta {
  key: ProjectChannelKey;
  label: string;
  shortLabel: string;
  defaultPlatform: string;
  activeBgClass: string;
  badgeClass: string;
  accentDot: string;
  description: string;
}

export const PROJECT_CHANNEL_META: Record<
  ProjectChannelKey,
  ProjectChannelMeta
> = {
  FACEBOOK: {
    key: "FACEBOOK",
    label: "Facebook / Fanpage",
    shortLabel: "Facebook",
    defaultPlatform: "Fanpage",
    activeBgClass: "bg-[#1877F2] text-white border-[#1877F2] shadow-xs",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    accentDot: "#1877F2",
    description: "Fanpage, Facebook cá nhân, Group cộng đồng",
  },
  TIKTOK: {
    key: "TIKTOK",
    label: "TikTok",
    shortLabel: "TikTok",
    defaultPlatform: "TikTok",
    activeBgClass: "bg-slate-950 text-white border-slate-950 shadow-xs",
    badgeClass: "bg-slate-900 text-white border-slate-800",
    accentDot: "#111827",
    description: "Series ngắn, Kế hoạch tập & Kịch bản quay dựng 9 cột",
  },
  GROUP_SEEDING: {
    key: "GROUP_SEEDING",
    label: "Group & Seeding",
    shortLabel: "Group & Seeding",
    defaultPlatform: "Group",
    activeBgClass:
      "bg-gradient-to-r from-[#0284C7] to-[#0D9488] text-white border-[#0284C7] shadow-xs",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    accentDot: "#0d9488",
    description: "FB Group Admin, FB Seeding, Group Zalo & theo dõi đăng bài / cmt",
  },
  YOUTUBE: {
    key: "YOUTUBE",
    label: "YouTube",
    shortLabel: "YouTube",
    defaultPlatform: "YouTube",
    activeBgClass: "bg-rose-600 text-white border-rose-600 shadow-xs",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    accentDot: "#e11d48",
    description: "Video dài, Shorts & hướng dẫn chuyên sâu",
  },
  INSTAGRAM: {
    key: "INSTAGRAM",
    label: "Instagram",
    shortLabel: "Instagram",
    defaultPlatform: "Instagram",
    activeBgClass:
      "bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white border-fuchsia-600 shadow-xs",
    badgeClass: "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200",
    accentDot: "#c026d3",
    description: "Reels, Carousel hình ảnh & Story",
  },
  THREADS: {
    key: "THREADS",
    label: "Threads",
    shortLabel: "Threads",
    defaultPlatform: "Threads",
    activeBgClass: "bg-neutral-900 text-white border-neutral-900 shadow-xs",
    badgeClass: "bg-neutral-100 text-neutral-800 border-neutral-300",
    accentDot: "#171717",
    description: "Bài ngắn quan điểm, tương tác nhanh",
  },
  WEBSITE: {
    key: "WEBSITE",
    label: "Website / Blog",
    shortLabel: "Website",
    defaultPlatform: "WEB",
    activeBgClass: "bg-emerald-600 text-white border-emerald-600 shadow-xs",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    accentDot: "#059669",
    description: "Bài SEO, Landing page & tin tức thương hiệu",
  },
};

export interface ChannelStrategyData {
  channelPositioning: string;
  vjPersona: string;
  editingStyle: string;
  postingSchedule: string;
  weeklyTarget: string;
  channelUrl: string;
  planSheetUrl: string;
  hashtagsDefault: string;
  notes: string;
}

export interface TikTokSeriesItem {
  id: string;
  name: string;
  industries: string[];
  persona: string;
  insight: string;
  priceAnchor: string;
  refUrl: string;
}

export interface TikTokEpisodeMeta {
  seriesId?: string;
  seriesName?: string;
  industries: string[];
  episodeNumber?: number | null;
  hook: string;
  storyline: string;
  textOnScreen: string;
  ctaComment: string;
  audioSfx: string;
  verificationNote: string;
  settingFormat: string;
}

export const DEFAULT_TIKTOK_INDUSTRIES: string[] = [
  "Mẹ và bé",
  "Thời trang",
  "Gia dụng",
  "F&B",
  "Sản phẩm địa phương",
];

export const DEFAULT_TIKTOK_FORMATS: string[] = [
  "Quay & Dựng (VJ)",
  "Dựng từ tư liệu",
  "Voice-over / B-roll",
  "Slideshow ảnh",
  "Livestream Cut",
];

export const SAMPLE_TIKTOK_SERIES: Omit<TikTokSeriesItem, "id">[] = [
  {
    name: "Thông tin",
    industries: ["Mẹ và bé", "Gia dụng"],
    persona: "Chuyên gia / Chủ shop chia sẻ kiến thức thẳng thắn",
    insight: "Người mới muốn lên sàn nhưng sợ sai luật, thiếu thông tin nền tảng",
    priceAnchor: "Giá trị miễn phí / Phễu nhận tài liệu",
    refUrl: "",
  },
  {
    name: "Nhật ký mẹ bỉm lên sàn",
    industries: ["Mẹ và bé"],
    persona: "Mẹ bỉm 26–32 tuổi, vừa chăm con vừa tập bán online tại nhà",
    insight: "Ít vốn, ít thời gian, sợ ôm hàng tồn và không biết quay video",
    priceAnchor: "Gói khởi đầu / Chi phí tối ưu",
    refUrl: "",
  },
  {
    name: "Xưởng nhỏ, đơn xa",
    industries: ["Thời trang", "Gia dụng"],
    persona: "Chủ xưởng sản xuất trực tiếp, muốn bán lẻ thẳng tới khách cuối",
    insight: "Hàng tốt giá xưởng nhưng không biết làm nội dung & vận hành sàn",
    priceAnchor: "Gói vận hành & tăng trưởng đơn",
    refUrl: "",
  },
  {
    name: "Thấy mới tin",
    industries: ["Gia dụng", "F&B"],
    persona: "Reviewer thực tế, test trực tiếp sản phẩm / quy trình trước ống kính",
    insight: "Khách hoài nghi quảng cáo nói quá, cần bằng chứng mắt thấy tai nghe",
    priceAnchor: "Chứng minh hiệu quả thực tế",
    refUrl: "",
  },
  {
    name: "Quà phố cổ lên sàn",
    industries: ["F&B", "Sản phẩm địa phương"],
    persona: "Người giữ nghề / đại diện đặc sản vùng miền muốn đưa hàng đi toàn quốc",
    insight: "Sợ khó bảo quản, khó đóng gói ship xa và khó cạnh tranh giá",
    priceAnchor: "Định vị đặc sản chất lượng cao",
    refUrl: "",
  },
];

const SERIES_BADGE_PALETTE = [
  "bg-violet-50 text-violet-800 border-violet-200",
  "bg-rose-50 text-rose-800 border-rose-200",
  "bg-sky-50 text-sky-800 border-sky-200",
  "bg-amber-50 text-amber-900 border-amber-200",
  "bg-emerald-50 text-emerald-800 border-emerald-200",
  "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200",
  "bg-cyan-50 text-cyan-800 border-cyan-200",
  "bg-orange-50 text-orange-800 border-orange-200",
] as const;

export function getSeriesBadgeClass(seriesName: string): string {
  const cleaned = (seriesName || "").trim().toLowerCase();
  if (!cleaned) return "bg-slate-100 text-slate-600 border-slate-200";
  let h = 0;
  for (let i = 0; i < cleaned.length; i++) {
    h = (h * 31 + cleaned.charCodeAt(i)) | 0;
  }
  return SERIES_BADGE_PALETTE[Math.abs(h) % SERIES_BADGE_PALETTE.length];
}

export function getProjectEnabledChannels(
  overviewJson: unknown
): ProjectChannelKey[] {
  const obj =
    overviewJson &&
    typeof overviewJson === "object" &&
    !Array.isArray(overviewJson)
      ? (overviewJson as Record<string, unknown>)
      : {};
  const raw = obj.enabledChannels;
  if (!Array.isArray(raw)) return [...DEFAULT_ENABLED_CHANNELS];
  const valid = new Set<ProjectChannelKey>(ALL_PROJECT_CHANNELS);
  const out: ProjectChannelKey[] = [];
  for (const item of raw) {
    const key = String(item ?? "").toUpperCase() as ProjectChannelKey;
    if (valid.has(key) && !out.includes(key)) {
      out.push(key);
    }
  }
  if (out.length === 0) return [...DEFAULT_ENABLED_CHANNELS];
  return out;
}

export function normalizeChannelStrategy(
  overviewJson: unknown,
  channel: ProjectChannelKey
): ChannelStrategyData {
  const obj =
    overviewJson &&
    typeof overviewJson === "object" &&
    !Array.isArray(overviewJson)
      ? (overviewJson as Record<string, unknown>)
      : {};
  const map =
    obj.channelOverviews &&
    typeof obj.channelOverviews === "object" &&
    !Array.isArray(obj.channelOverviews)
      ? (obj.channelOverviews as Record<string, unknown>)
      : {};
  const raw =
    map[channel] &&
    typeof map[channel] === "object" &&
    !Array.isArray(map[channel])
      ? (map[channel] as Record<string, unknown>)
      : {};

  return {
    channelPositioning: String(raw.channelPositioning ?? ""),
    vjPersona: String(raw.vjPersona ?? ""),
    editingStyle: String(raw.editingStyle ?? ""),
    postingSchedule: String(raw.postingSchedule ?? ""),
    weeklyTarget: String(raw.weeklyTarget ?? ""),
    channelUrl: String(raw.channelUrl ?? ""),
    planSheetUrl: String(raw.planSheetUrl ?? ""),
    hashtagsDefault: String(raw.hashtagsDefault ?? ""),
    notes: String(raw.notes ?? ""),
  };
}

export function getTikTokOptions(overviewJson: unknown): {
  industries: string[];
  formats: string[];
} {
  const obj =
    overviewJson &&
    typeof overviewJson === "object" &&
    !Array.isArray(overviewJson)
      ? (overviewJson as Record<string, unknown>)
      : {};

  const parseList = (raw: unknown, fallback: string[]) => {
    if (!Array.isArray(raw)) return [...fallback];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of raw) {
      const cleaned = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(cleaned);
    }
    return out.length > 0 ? out : [...fallback];
  };

  return {
    industries: parseList(obj.tiktokIndustries, DEFAULT_TIKTOK_INDUSTRIES),
    formats: parseList(obj.tiktokFormats, DEFAULT_TIKTOK_FORMATS),
  };
}

export function normalizeTikTokSeriesList(
  contentMatrixJson: unknown
): TikTokSeriesItem[] {
  const obj =
    contentMatrixJson &&
    typeof contentMatrixJson === "object" &&
    !Array.isArray(contentMatrixJson)
      ? (contentMatrixJson as Record<string, unknown>)
      : {};
  const rawList = obj.tiktokSeries;
  if (!Array.isArray(rawList)) return [];

  const out: TikTokSeriesItem[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const name = String(r.name ?? "").trim();
    if (!name) continue;
    const rawIndustries = Array.isArray(r.industries) ? r.industries : [];
    const industries = Array.from(
      new Set(
        rawIndustries
          .map((x) => String(x ?? "").trim())
          .filter(Boolean)
      )
    );
    out.push({
      id: String(r.id ?? "").trim() || `tts-${i + 1}`,
      name,
      industries,
      persona: String(r.persona ?? "").trim(),
      insight: String(r.insight ?? "").trim(),
      priceAnchor: String(r.priceAnchor ?? "").trim(),
      refUrl: String(r.refUrl ?? "").trim(),
    });
  }
  return out;
}

export function normalizeTikTokEpisodeMeta(raw: unknown): TikTokEpisodeMeta {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const rawIndustries = Array.isArray(obj.industries) ? obj.industries : [];
  const industries = Array.from(
    new Set(
      rawIndustries.map((x) => String(x ?? "").trim()).filter(Boolean)
    )
  );
  const rawEp = Number(obj.episodeNumber);
  const episodeNumber =
    Number.isFinite(rawEp) && rawEp > 0 ? Math.trunc(rawEp) : null;

  return {
    seriesId: String(obj.seriesId ?? "").trim() || undefined,
    seriesName: String(obj.seriesName ?? "").trim() || undefined,
    industries,
    episodeNumber,
    hook: String(obj.hook ?? "").trim(),
    storyline: String(obj.storyline ?? "").trim(),
    textOnScreen: String(obj.textOnScreen ?? "").trim(),
    ctaComment: String(obj.ctaComment ?? "").trim(),
    audioSfx: String(obj.audioSfx ?? "").trim(),
    verificationNote: String(obj.verificationNote ?? "").trim(),
    settingFormat: String(obj.settingFormat ?? "").trim(),
  };
}

/**
 * Xác định 1 đầu việc Content thuộc kênh nền tảng nào trong dự án.
 * Các kênh tùy chọn nếu không được bật trong dự án sẽ rơi gọn về FACEBOOK để không bao giờ bị ẩn mất dữ liệu cũ.
 */
export function resolveTaskChannelKey(
  platformRaw: string | null | undefined,
  enabledChannels: ProjectChannelKey[]
): ProjectChannelKey {
  const p = String(platformRaw ?? "").trim().toLowerCase();
  const enabledSet = new Set(enabledChannels);

  if (p.includes("tiktok") && enabledSet.has("TIKTOK")) return "TIKTOK";
  if (
    (p.includes("group") ||
      p.includes("nhóm") ||
      p.includes("seeding") ||
      p.includes("zalo")) &&
    enabledSet.has("GROUP_SEEDING")
  ) {
    return "GROUP_SEEDING";
  }
  if ((p.includes("youtube") || p.includes("yt")) && enabledSet.has("YOUTUBE")) {
    return "YOUTUBE";
  }
  if ((p.includes("instagram") || p === "ig") && enabledSet.has("INSTAGRAM")) {
    return "INSTAGRAM";
  }
  if (p.includes("thread") && enabledSet.has("THREADS")) return "THREADS";
  if ((p === "web" || p.includes("website") || p.includes("blog")) && enabledSet.has("WEBSITE")) {
    return "WEBSITE";
  }
  if (enabledSet.has("FACEBOOK")) return "FACEBOOK";
  return enabledChannels[0] ?? "FACEBOOK";
}

export function isTaskInChannel(
  task: Pick<TaskItem, "platform">,
  channel: ProjectChannelKey,
  enabledChannels: ProjectChannelKey[]
): boolean {
  return resolveTaskChannelKey(task.platform, enabledChannels) === channel;
}

export function getNextEpisodeNumberForSeries(
  tiktokTasks: TaskItem[],
  seriesId?: string | null
): number {
  let maxEp = 0;
  for (const t of tiktokTasks) {
    const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
    if (seriesId && meta.seriesId !== seriesId) continue;
    if (!seriesId && meta.seriesId) continue;
    if (meta.episodeNumber && meta.episodeNumber > maxEp) {
      maxEp = meta.episodeNumber;
    }
  }
  return maxEp + 1;
}

export function makeTikTokSeriesId(): string {
  return `tts-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Đổ tự động dữ liệu từ Khung ý tập (Hook, Mạch kể chuyện, Text on screen, Câu chốt, SFX)
 * + Series (Nhân vật giả định, Ref) sang Bảng kịch bản chi tiết 9 cột (ShootScriptBrief).
 */
export function buildShootScriptFromEpisodeMeta(
  title: string,
  meta: TikTokEpisodeMeta,
  series?: TikTokSeriesItem | null
): ShootScriptBrief {
  const base = createDefaultShootScript();
  const epPrefix = meta.episodeNumber ? `TẬP ${meta.episodeNumber}: ` : "";
  const seriesPrefix = series?.name ? `[${series.name}] ` : "";

  const rows = [
    createEmptyShootScriptRow("HOOK", {
      duration: "0–5s",
      editNote: meta.audioSfx ? `SFX/Nhạc: ${meta.audioSfx}` : "Cắt nhanh giữ nhịp 3s đầu",
      cameraAngle: "Cận / Trung cảnh VJ nhìn thẳng ống kính",
      visualContext: meta.settingFormat || "Bối cảnh mở đầu tạo chú ý ngay lập tức",
      dialogue: meta.hook || "",
      textOnScreen: meta.textOnScreen
        ? meta.textOnScreen.split("\n")[0] || meta.textOnScreen
        : "",
      comment: series?.refUrl || "",
    }),
    createEmptyShootScriptRow("BODY", {
      duration: "5–45s",
      editNote: meta.audioSfx || "Chèn B-roll & nhấn keyword theo lời thoại",
      cameraAngle: "Trung cảnh kết hợp B-roll cận thao tác / sản phẩm",
      visualContext: meta.settingFormat || "",
      dialogue: meta.storyline || "",
      textOnScreen: meta.textOnScreen || "",
      comment: meta.verificationNote ? `Kiểm chứng: ${meta.verificationNote}` : "",
    }),
    createEmptyShootScriptRow("CTA", {
      duration: "45–60s",
      editNote: "Endframe + chữ nổi CTA kéo comment / follow",
      cameraAngle: "Trung cảnh VJ tương tác trực tiếp",
      visualContext: meta.settingFormat || "",
      dialogue: meta.ctaComment || "",
      textOnScreen: meta.ctaComment || "",
      comment: series?.refUrl || "",
    }),
  ];

  return {
    ...base,
    scriptTitle: `${seriesPrefix}${epPrefix}${title}`.trim().toUpperCase(),
    vjGenderRole: series?.persona || "",
    vjVoiceMood: "",
    vjOutfit: "",
    estimatedDuration: "~45–60 giây",
    overallStructure: "HOOK (3–5s) → MẠCH KỂ CHUYỆN → CÂU CHỐT / KÉO COMMENT",
    settingAndStyle: [
      meta.settingFormat ? `Bối cảnh/Format: ${meta.settingFormat}` : null,
      meta.audioSfx ? `Âm thanh/SFX: ${meta.audioSfx}` : null,
      meta.verificationNote ? `Lưu ý kiểm chứng: ${meta.verificationNote}` : null,
    ]
      .filter(Boolean)
      .join(" | "),
    rows,
  };
}

/**
 * Chuẩn hóa MediaBriefItem đầu tiên (Kịch bản Video) của 1 tập TikTok để chỉnh sửa hoặc bắn sang Order Quay/Dựng.
 */
export function getOrInitEpisodeVideoBriefItem(
  task: TaskItem,
  series?: TikTokSeriesItem | null
): MediaBriefItem {
  const raw = Array.isArray(task.mediaBriefItemsJson)
    ? (task.mediaBriefItemsJson as MediaBriefItem[])
    : [];
  if (raw.length > 0 && raw[0] && typeof raw[0] === "object") {
    const first = raw[0];
    return {
      ...first,
      id: first.id || `tt-vid-${task.id}`,
      ratio: first.ratio || "1080 × 1920 (9:16 TikTok / Reels / Story)",
      videoKind: first.videoKind || "SHOOT_AND_EDIT",
      shootScript:
        (first.videoKind || "SHOOT_AND_EDIT") === "SHOOT_AND_EDIT"
          ? first.shootScript ??
            buildShootScriptFromEpisodeMeta(
              task.title,
              normalizeTikTokEpisodeMeta(task.tiktokMetaJson),
              series
            )
          : first.shootScript,
    };
  }
  const meta = normalizeTikTokEpisodeMeta(task.tiktokMetaJson);
  return {
    id: `tt-vid-${task.id}`,
    ratio: "1080 × 1920 (9:16 TikTok / Reels / Story)",
    content: "",
    sampleUrl: series?.refUrl || "",
    note: meta.verificationNote || "",
    videoKind: "SHOOT_AND_EDIT",
    shootScript: buildShootScriptFromEpisodeMeta(task.title, meta, series),
  };
}
