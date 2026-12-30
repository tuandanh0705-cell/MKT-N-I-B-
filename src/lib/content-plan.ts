import type { TaskItem } from "@/types/crm";
import type { TaskStatus, TaskType, UserRole } from "@/generated/prisma/client";

export interface ProjectOverviewData {
  productSummary: string;
  targetAudience: string;
  painPoints: string;
  usp: string;
  toneAndVoice: string;
  forbiddenNotes: string;
  planSheetUrl: string;
  hashtagsDefault: string;
  routeOptions?: string[];
  platformOptions?: string[];
  formatOptions?: string[];
}

export type ProjectContentOptionKind = "ROUTES" | "PLATFORMS" | "FORMATS";

export interface ProjectContentOptions {
  routes: string[];
  platforms: string[];
  formats: string[];
  hasCustomRoutes: boolean;
  hasCustomPlatforms: boolean;
  hasCustomFormats: boolean;
}

export interface MatrixDepthRow {
  key: string;
  label: string;
  goal: string;
}

export interface ContentMatrixTopic {
  id: string;
  title: string;
}

export interface ContentMatrixIdea {
  id: string;
  topicId: string;
  depthKey: string;
  text: string;
  route?: string;
  format?: string;
  linkedTaskId?: string | null;
}

export interface ContentMatrixData {
  depths: MatrixDepthRow[];
  topics: ContentMatrixTopic[];
  ideas: ContentMatrixIdea[];
}

export const DEFAULT_MATRIX_DEPTHS: MatrixDepthRow[] = [
  {
    key: "DEFINITION",
    label: "Định Nghĩa",
    goal: "Giúp người mới hiểu đúng khái niệm nền tảng",
  },
  {
    key: "MISCONCEPTION",
    label: "Hiểu Lầm",
    goal: "Người mới thường hiểu sai gì",
  },
  {
    key: "SIGNS",
    label: "Dấu hiệu",
    goal: "Làm sao để nhận ra mình đang gặp vấn đề này",
  },
  {
    key: "CAUSE",
    label: "Nguyên nhân",
    goal: "Vì sao chuyện đó xảy ra",
  },
  {
    key: "METHOD",
    label: "Phương pháp",
    goal: "Hướng dẫn cụ thể, để làm",
  },
  {
    key: "CASE",
    label: "Case",
    goal: "Giải case",
  },
  {
    key: "OPINION",
    label: "Quan điểm",
    goal: "Tạo màu sắc, giúp kênh có lập trình và chiều sâu hơn",
  },
];

export const CONTENT_ROUTE_OPTIONS = [
  {
    value: "EDUCATE",
    label: "EDUCATE",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  {
    value: "SO SÁNH",
    label: "SO SÁNH",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    value: "VẤN ĐỀ - GP",
    label: "VẤN ĐỀ - GP",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
  {
    value: "SỰ KIỆN",
    label: "SỰ KIỆN",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  {
    value: "CASE",
    label: "CASE STUDY",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    value: "BÁN HÀNG",
    label: "BÁN HÀNG / PR",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
  },
  {
    value: "QUAN ĐIỂM",
    label: "QUAN ĐIỂM",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
] as const;

export const POST_FORMAT_OPTIONS = [
  "Ảnh",
  "Video",
  "Carousel",
  "Reels",
  "Bài chữ",
  "Livestream",
] as const;

export const CONTENT_PLATFORM_OPTIONS = [
  "Fanpage",
  "TikTok",
  "WEB",
  "Facebook",
  "Group",
  "Instagram",
  "YouTube",
  "Threads",
  "Zalo",
  "Shopee",
] as const;

export const DEFAULT_PROJECT_ROUTES: string[] = CONTENT_ROUTE_OPTIONS.map(
  (o) => o.label
);
export const DEFAULT_PROJECT_PLATFORMS: string[] = [...CONTENT_PLATFORM_OPTIONS];
export const DEFAULT_PROJECT_FORMATS: string[] = [...POST_FORMAT_OPTIONS];

const CUSTOM_ROUTE_BADGE_PALETTE = [
  "bg-teal-50 text-teal-800 border-teal-200",
  "bg-cyan-50 text-cyan-800 border-cyan-200",
  "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200",
  "bg-pink-50 text-pink-800 border-pink-200",
  "bg-lime-50 text-lime-800 border-lime-200",
  "bg-amber-50 text-amber-800 border-amber-200",
  "bg-violet-50 text-violet-800 border-violet-200",
  "bg-indigo-50 text-indigo-800 border-indigo-200",
  "bg-emerald-50 text-emerald-800 border-emerald-200",
  "bg-rose-50 text-rose-800 border-rose-200",
] as const;

function hashStringIndex(input: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % mod;
}

export function sanitizeOptionList(raw: unknown, maxItems = 30): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = String(item ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function getProjectContentOptions(
  overviewJson: unknown
): ProjectContentOptions {
  const obj =
    overviewJson && typeof overviewJson === "object" && !Array.isArray(overviewJson)
      ? (overviewJson as Record<string, unknown>)
      : {};
  const customRoutes = sanitizeOptionList(obj.routeOptions);
  const customPlatforms = sanitizeOptionList(obj.platformOptions);
  const customFormats = sanitizeOptionList(obj.formatOptions);

  return {
    routes: customRoutes.length > 0 ? customRoutes : DEFAULT_PROJECT_ROUTES,
    platforms:
      customPlatforms.length > 0 ? customPlatforms : DEFAULT_PROJECT_PLATFORMS,
    formats: customFormats.length > 0 ? customFormats : DEFAULT_PROJECT_FORMATS,
    hasCustomRoutes: customRoutes.length > 0,
    hasCustomPlatforms: customPlatforms.length > 0,
    hasCustomFormats: customFormats.length > 0,
  };
}

export function normalizeRouteSelectValue(
  route: string | null | undefined,
  routeOptions: string[]
): string {
  const raw = String(route ?? "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  const exact = routeOptions.find((opt) => opt.toLowerCase() === lower);
  if (exact) return exact;

  // Tương thích ngược với dữ liệu cũ lưu "CASE" hoặc "BÁN HÀNG"
  if (lower === "case") {
    const legacy = routeOptions.find((opt) => opt.toLowerCase() === "case study");
    if (legacy) return legacy;
  }
  if (lower === "bán hàng") {
    const legacy = routeOptions.find(
      (opt) => opt.toLowerCase() === "bán hàng / pr"
    );
    if (legacy) return legacy;
  }
  return raw;
}

export function ensureOptionIncluded(
  options: string[],
  currentValue?: string | null
): string[] {
  const cleaned = String(currentValue ?? "").trim();
  if (!cleaned) return options;
  if (options.some((opt) => opt.toLowerCase() === cleaned.toLowerCase())) {
    return options;
  }
  return [...options, cleaned];
}

export function getContentRouteMeta(route?: string | null): {
  label: string;
  badgeClass: string;
} {
  const raw = String(route ?? "").trim();
  if (!raw) {
    return {
      label: "Chưa gắn tuyến",
      badgeClass: "bg-slate-50 text-slate-500 border-slate-200",
    };
  }
  const upper = raw.toUpperCase();
  if (upper === "EDUCATE") return CONTENT_ROUTE_OPTIONS[0];
  if (upper === "SO SÁNH" || upper === "SO SANH") {
    return CONTENT_ROUTE_OPTIONS[1];
  }
  if (
    upper === "VẤN ĐỀ - GP" ||
    upper === "VAN DE - GP" ||
    upper === "VĐỀ - GP"
  ) {
    return CONTENT_ROUTE_OPTIONS[2];
  }
  if (upper === "SỰ KIỆN" || upper === "SU KIEN") {
    return CONTENT_ROUTE_OPTIONS[3];
  }
  if (upper === "CASE" || upper === "CASE STUDY") {
    return CONTENT_ROUTE_OPTIONS[4];
  }
  if (upper === "BÁN HÀNG" || upper === "BÁN HÀNG / PR") {
    return CONTENT_ROUTE_OPTIONS[5];
  }
  if (upper === "QUAN ĐIỂM" || upper === "QUAN DIEM") {
    return CONTENT_ROUTE_OPTIONS[6];
  }
  return {
    label: raw,
    badgeClass:
      CUSTOM_ROUTE_BADGE_PALETTE[
        hashStringIndex(upper, CUSTOM_ROUTE_BADGE_PALETTE.length)
      ],
  };
}

export function getPostFormatMeta(format?: string | null): {
  label: string;
  badgeClass: string;
} {
  const f = String(format ?? "").trim() || "Ảnh";
  const lower = f.toLowerCase();
  if (lower.includes("video") || lower.includes("reel")) {
    return {
      label: f,
      badgeClass: "bg-amber-100/90 text-amber-900 border-amber-300",
    };
  }
  if (lower.includes("carousel") || lower.includes("album")) {
    return {
      label: f,
      badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
    };
  }
  if (lower.includes("live")) {
    return {
      label: f,
      badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
    };
  }
  if (lower.includes("chữ") || lower.includes("text")) {
    return {
      label: f,
      badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    };
  }
  return {
    label: f,
    badgeClass: "bg-orange-100/80 text-orange-900 border-orange-200",
  };
}

export const UNIFIED_CONTENT_STATUS_OPTIONS: Array<{
  value: TaskStatus;
  label: string;
}> = [
  { value: "DRAFT", label: "Nháp" },
  { value: "BRIEF_REVIEW", label: "Duyệt Brief" },
  { value: "IN_PROGRESS", label: "Đang làm" },
  { value: "REQUESTER_REVIEW", label: "Chờ Order check" },
  { value: "WAITING_APPROVAL", label: "Chờ Leader duyệt" },
  { value: "REVISION_NEEDED", label: "Cần sửa lại" },
  { value: "APPROVED_FINAL", label: "Đã duyệt Final" },
  { value: "PUBLISHED", label: "Đã Air / Đăng" },
  { value: "DONE", label: "Hoàn tất" },
];

export function getAllowedContentStatusesForRole(
  role: UserRole,
  currentStatus: TaskStatus
): Array<{ value: TaskStatus; label: string; disabled?: boolean }> {
  if (role === "LEADER") {
    return UNIFIED_CONTENT_STATUS_OPTIONS;
  }
  const canPublishOrDone =
    currentStatus === "APPROVED_FINAL" ||
    currentStatus === "PUBLISHED" ||
    currentStatus === "DONE";
  return UNIFIED_CONTENT_STATUS_OPTIONS.map((opt) => {
    const allowed =
      opt.value === "DRAFT" ||
      opt.value === "BRIEF_REVIEW" ||
      opt.value === "IN_PROGRESS" ||
      opt.value === "WAITING_APPROVAL" ||
      (canPublishOrDone &&
        (opt.value === "PUBLISHED" || opt.value === "DONE")) ||
      opt.value === currentStatus;
    return { ...opt, disabled: !allowed };
  });
}

export function getContentStatusDisplay(
  status: TaskStatus,
  isAired?: boolean
): { label: string; badgeClass: string } {
  if (isAired || status === "PUBLISHED") {
    return {
      label: "Đã Air / Đăng",
      badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    };
  }
  switch (status) {
    case "DRAFT":
      return {
        label: "Nháp",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
    case "BRIEF_REVIEW":
      return {
        label: "Duyệt Brief",
        badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
      };
    case "IN_PROGRESS":
      return {
        label: "Đang làm",
        badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
      };
    case "REQUESTER_REVIEW":
      return {
        label: "Chờ Order check",
        badgeClass: "bg-cyan-50 text-cyan-900 border-cyan-200",
      };
    case "WAITING_APPROVAL":
      return {
        label: "Chờ Leader duyệt",
        badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
      };
    case "REVISION_NEEDED":
      return {
        label: "Cần sửa lại",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      };
    case "APPROVED_FINAL":
      return {
        label: "Đã duyệt Final",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
      };
    case "DONE":
      return {
        label: "Hoàn tất",
        badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
      };
    default:
      return {
        label: status,
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
  }
}

export function deriveDefaultFormat(task: Pick<TaskItem, "postFormat" | "taskType" | "fbPostLayout">): string {
  if (task.postFormat) return task.postFormat;
  if (task.taskType === "MEDIA_VIDEO" || task.fbPostLayout === "REELS_VERTICAL") {
    return "Video";
  }
  if (task.fbPostLayout === "ALBUM_2" || task.fbPostLayout === "ALBUM_4") {
    return "Carousel";
  }
  return "Ảnh";
}

export function isContentTaskItem(task: {
  taskType: TaskType;
  isTrackingOnly?: boolean | null;
  postFormat?: string | null;
  matrixIdeaId?: string | null;
  contentAngle?: string | null;
}): boolean {
  if (task.isTrackingOnly) return false;
  return (
    task.taskType === "CONTENT_SOCIAL" ||
    task.taskType === "CONTENT_ADS" ||
    task.taskType === "CONTENT_WEB" ||
    task.taskType === "SEEDING_SUPPORT" ||
    Boolean(task.postFormat || task.matrixIdeaId || task.contentAngle)
  );
}

export function normalizeProjectOverview(
  raw: unknown,
  fallbackDescription?: string | null
): ProjectOverviewData {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const routeOptions = sanitizeOptionList(obj.routeOptions);
  const platformOptions = sanitizeOptionList(obj.platformOptions);
  const formatOptions = sanitizeOptionList(obj.formatOptions);
  return {
    productSummary: String(obj.productSummary ?? fallbackDescription ?? ""),
    targetAudience: String(obj.targetAudience ?? ""),
    painPoints: String(obj.painPoints ?? ""),
    usp: String(obj.usp ?? ""),
    toneAndVoice: String(obj.toneAndVoice ?? ""),
    forbiddenNotes: String(obj.forbiddenNotes ?? ""),
    planSheetUrl: String(obj.planSheetUrl ?? ""),
    hashtagsDefault: String(obj.hashtagsDefault ?? ""),
    ...(routeOptions.length > 0 ? { routeOptions } : {}),
    ...(platformOptions.length > 0 ? { platformOptions } : {}),
    ...(formatOptions.length > 0 ? { formatOptions } : {}),
  };
}

export function normalizeContentMatrix(raw: unknown): ContentMatrixData {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const rawDepths = Array.isArray(obj.depths) ? obj.depths : [];
  const depths: MatrixDepthRow[] =
    rawDepths.length > 0
      ? rawDepths.map((d, idx) => {
          const item = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
          return {
            key: String(item.key || `DEPTH_${idx + 1}`),
            label: String(item.label || `Tầng ${idx + 1}`),
            goal: String(item.goal ?? ""),
          };
        })
      : DEFAULT_MATRIX_DEPTHS;

  const rawTopics = Array.isArray(obj.topics) ? obj.topics : [];
  const topics: ContentMatrixTopic[] =
    rawTopics.length > 0
      ? rawTopics.map((t, idx) => {
          const item = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
          return {
            id: String(item.id || `topic-${idx + 1}`),
            title: String(item.title || `TOPIC #${idx + 1}`),
          };
        })
      : [{ id: "topic-default-1", title: "TOPIC: Chủ đề trọng tâm #1" }];

  const rawIdeas = Array.isArray(obj.ideas) ? obj.ideas : [];
  const ideas: ContentMatrixIdea[] = rawIdeas
    .map((idea, idx) => {
      const item = (idea && typeof idea === "object" ? idea : {}) as Record<string, unknown>;
      return {
        id: String(item.id || `idea-${idx + 1}`),
        topicId: String(item.topicId || topics[0].id),
        depthKey: String(item.depthKey || depths[0].key),
        text: String(item.text ?? "").trim(),
        route: item.route ? String(item.route) : undefined,
        format: item.format ? String(item.format) : undefined,
        linkedTaskId: item.linkedTaskId ? String(item.linkedTaskId) : null,
      };
    })
    .filter((i) => i.text.length > 0);

  return { depths, topics, ideas };
}

export function inferRouteAndFormatFromText(
  text: string,
  fallbackRoute?: string,
  fallbackFormat?: string
): { route?: string; format?: string } {
  const lower = text.toLowerCase();
  let route = fallbackRoute;
  if (!route) {
    if (lower.includes("educate")) route = "EDUCATE";
    else if (lower.includes("so sánh") || lower.includes("so sanh")) route = "SO SÁNH";
    else if (lower.includes("vđề") || lower.includes("vấn đề") || lower.includes("vde-gp")) {
      route = "VẤN ĐỀ - GP";
    } else if (lower.includes("case")) route = "CASE";
    else if (lower.includes("sự kiện")) route = "SỰ KIỆN";
  }
  let format = fallbackFormat;
  if (!format) {
    if (lower.includes("video") || lower.includes("vid")) format = "Video";
    else if (lower.includes("reel")) format = "Reels";
    else if (lower.includes("carousel") || lower.includes("album")) format = "Carousel";
    else if (lower.includes("ảnh") || lower.includes("anh")) format = "Ảnh";
  }
  return { route, format };
}

export function parseShortVnDateToIso(raw: string, fallbackYear: number): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const [, mm, dd] = cleaned.split("-").map(Number);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${cleaned}T09:00:00+07:00`;
    }
    return null;
  }
  const m = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})(?:[\/\-\.](\d{2,4}))?$/);
  if (!m) return null;
  const dayNum = Number(m[1]);
  const monthNum = Number(m[2]);
  if (dayNum < 1 || dayNum > 31 || monthNum < 1 || monthNum > 12) return null;
  const day = String(dayNum).padStart(2, "0");
  const month = String(monthNum).padStart(2, "0");
  let year = fallbackYear;
  if (m[3]) {
    year = m[3].length === 2 ? Number(`20${m[3]}`) : Number(m[3]);
  }
  return `${year}-${month}-${day}T09:00:00+07:00`;
}

export interface ParsedSheetTimelineRow {
  publishDateIso: string | null;
  route: string;
  title: string;
  platform: string;
  caption: string;
  format: string;
  mediaDueIso: string | null;
  contentDueIso: string | null;
  statusRaw?: string;
  productLink: string;
}

/**
 * Tách dữ liệu TSV chuẩn RFC-4180 (Google Sheets / Excel):
 * Giữ nguyên toàn bộ dấu xuống dòng (`\n`), dấu Tab (`\t`) và dấu ngoặc kép thoát (`""`) nằm bên trong 1 ô được bọc `"..."`,
 * tránh tình trạng 1 ô Bài viết nhiều dòng bị xé thành nhiều bài viết giả.
 */
export function parseQuotedTsvMatrix(rawTsv: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < rawTsv.length; i += 1) {
    const ch = rawTsv[i];

    if (inQuotes) {
      if (ch === '"') {
        if (rawTsv[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else if (ch === "\r") {
        if (rawTsv[i + 1] === "\n") {
          i += 1;
        }
        currentCell += "\n";
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
    } else if (ch === "\t") {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (ch === "\r") {
      if (rawTsv[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else if (ch === "\n") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => r.some((c) => c.length > 0));
}

function normalizeHeaderToken(cell: string): string {
  return cell
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

interface DetectedSheetColumns {
  headerRowIndex: number;
  publishDateCol: number;
  fixPublishDateCol: number;
  routeCol: number;
  titleCol: number;
  platformCol: number;
  captionCol: number;
  formatCol: number;
  mediaDueCol: number;
  contentDueCol: number;
  statusCol: number;
  productLinkCol: number;
}

function detectHeaderColumns(matrix: string[][]): DetectedSheetColumns | null {
  const scanLimit = Math.min(matrix.length, 6);
  for (let rIdx = 0; rIdx < scanLimit; rIdx += 1) {
    const row = matrix[rIdx];
    let publishDateCol = -1;
    let fixPublishDateCol = -1;
    let routeCol = -1;
    let titleCol = -1;
    let platformCol = -1;
    let captionCol = -1;
    let formatCol = -1;
    let mediaDueCol = -1;
    let contentDueCol = -1;
    let statusCol = -1;
    let productLinkCol = -1;
    let matchedCount = 0;

    row.forEach((rawCell, cIdx) => {
      const h = normalizeHeaderToken(rawCell);
      if (!h) return;

      if (
        fixPublishDateCol === -1 &&
        ((h.includes("FIX") && h.includes("NGAY")) ||
          h === "FIX NGAY DANG" ||
          h === "NGAY CHOT")
      ) {
        fixPublishDateCol = cIdx;
        matchedCount += 1;
      } else if (
        publishDateCol === -1 &&
        (h === "NGAY DANG" ||
          h === "NGAY" ||
          h.startsWith("NGAY DANG") ||
          h === "LICH DANG")
      ) {
        publishDateCol = cIdx;
        matchedCount += 1;
      } else if (
        routeCol === -1 &&
        (h.includes("TUYEN") || h === "GOC" || h === "NHOM NOI DUNG")
      ) {
        routeCol = cIdx;
        matchedCount += 1;
      } else if (
        titleCol === -1 &&
        (h === "NOI DUNG" ||
          h === "IDEA" ||
          h === "TIEU DE" ||
          h === "CHU DE" ||
          h === "Y TUONG")
      ) {
        titleCol = cIdx;
        matchedCount += 1;
      } else if (
        platformCol === -1 &&
        (h.includes("NEN TANG") || h === "KENH" || h === "PLATFORM")
      ) {
        platformCol = cIdx;
        matchedCount += 1;
      } else if (
        captionCol === -1 &&
        (h === "BAI VIET" ||
          h.includes("BAI VIET") ||
          h === "CAPTION" ||
          h.includes("KICH BAN"))
      ) {
        captionCol = cIdx;
        matchedCount += 1;
      } else if (
        formatCol === -1 &&
        (h === "FORMAT" || h === "DINH DANG" || h === "LOAI")
      ) {
        formatCol = cIdx;
        matchedCount += 1;
      } else if (
        mediaDueCol === -1 &&
        h.includes("DEADLINE") &&
        (h.includes("ANH") || h.includes("MEDIA") || h.includes("AN PHAM") || h.includes("DESIGN"))
      ) {
        mediaDueCol = cIdx;
        matchedCount += 1;
      } else if (
        contentDueCol === -1 &&
        h.includes("DEADLINE") &&
        (h.includes("CONTENT") || h.includes("BAI") || h.includes("VIET"))
      ) {
        contentDueCol = cIdx;
        matchedCount += 1;
      } else if (
        statusCol === -1 &&
        (h.includes("TINH TRANG") || h.includes("TRANG THAI") || h === "STATUS")
      ) {
        statusCol = cIdx;
        matchedCount += 1;
      } else if (
        productLinkCol === -1 &&
        (h.includes("LINK SP") || h.includes("LINK SAN PHAM") || h.includes("PRODUCT"))
      ) {
        productLinkCol = cIdx;
        matchedCount += 1;
      }
    });

    if (matchedCount >= 3 && (titleCol !== -1 || captionCol !== -1)) {
      return {
        headerRowIndex: rIdx,
        publishDateCol,
        fixPublishDateCol,
        routeCol,
        titleCol,
        platformCol,
        captionCol,
        formatCol,
        mediaDueCol,
        contentDueCol,
        statusCol,
        productLinkCol,
      };
    }
  }
  return null;
}

/**
 * Parse các dòng copy từ Google Sheet TIMELINE ĐĂNG BÀI (phân tách bằng Tab):
 * - Hỗ trợ ô nhiều dòng được Google Sheets bọc dấu ngoặc kép `"..."` (KHÔNG xé lẻ 1 bài thành nhiều bài).
 * - Hỗ trợ cả mẫu chuẩn 10 cột (`Ngày đăng | Tuyến | Nội dung | Nền tảng | Bài viết | Format | Deadline ảnh | Deadline content | Tình trạng | Link SP`)
 *   LẪN mẫu có thêm cột `FIX NGÀY ĐĂNG` (`Ngày đăng | Fix ngày đăng | Tuyến | Nội dung | Nền tảng | Bài viết | Format | Deadline ảnh | Deadline content | Tình trạng | Link SP`),
 *   cả khi copy kèm dòng tiêu đề hoặc chỉ copy các dòng dữ liệu!
 */
export function parseGoogleSheetTimelineTsv(
  rawTsv: string,
  fallbackYear: number = new Date().getFullYear()
): ParsedSheetTimelineRow[] {
  const matrix = parseQuotedTsvMatrix(rawTsv);
  if (matrix.length === 0) return [];

  const detectedHeader = detectHeaderColumns(matrix);
  const startRowIdx = detectedHeader ? detectedHeader.headerRowIndex + 1 : 0;

  // Khi người dùng chỉ copy các dòng dữ liệu (không copy dòng header):
  // Tự động nhận diện mẫu có thêm cột `FIX NGÀY ĐĂNG` ở cột thứ 2 (cols[1] là ngày hợp lệ & cols[2] không phải ngày)
  let hasFixDateColumn = false;
  if (!detectedHeader) {
    for (const cols of matrix) {
      if (cols.length < 4) continue;
      const col1Date = parseShortVnDateToIso(cols[1] || "", fallbackYear);
      const col2Date = parseShortVnDateToIso(cols[2] || "", fallbackYear);
      if (col1Date && !col2Date) {
        hasFixDateColumn = true;
        break;
      }
    }
  }

  const hasMultiColumnRows = matrix.some((r) => r.length >= 3);
  const rows: ParsedSheetTimelineRow[] = [];

  for (let rIdx = startRowIdx; rIdx < matrix.length; rIdx += 1) {
    const cols = matrix[rIdx];

    // Bỏ qua các dòng tiêu đề phụ / ghi chú đầu sheet chỉ có ô đầu tiên (cols[0]) không rỗng
    // (nhưng vẫn giữ dòng bài viết thật nếu nội dung nằm ở cột Nội dung / Bài viết như cột 3–5)
    const nonEmptyIndices = cols
      .map((c, idx) => (c.length > 0 ? idx : -1))
      .filter((idx) => idx >= 0);
    if (
      hasMultiColumnRows &&
      nonEmptyIndices.length === 1 &&
      nonEmptyIndices[0] === 0
    ) {
      continue;
    }

    const pick = (idx: number): string =>
      idx >= 0 && idx < cols.length ? cols[idx] || "" : "";

    let publishDateIso: string | null = null;
    let route = "";
    let rawTitle = "";
    let platform = "Facebook";
    let caption = "";
    let format = "Ảnh";
    let mediaDueIso: string | null = null;
    let contentDueIso: string | null = null;
    let statusRaw = "";
    let productLink = "";

    if (detectedHeader) {
      const fixDate = parseShortVnDateToIso(
        pick(detectedHeader.fixPublishDateCol),
        fallbackYear
      );
      const origDate = parseShortVnDateToIso(
        pick(detectedHeader.publishDateCol),
        fallbackYear
      );
      publishDateIso = fixDate ?? origDate;
      route = pick(detectedHeader.routeCol);
      rawTitle = pick(detectedHeader.titleCol);
      platform = pick(detectedHeader.platformCol) || "Facebook";
      caption = pick(detectedHeader.captionCol);
      format = pick(detectedHeader.formatCol) || "Ảnh";
      mediaDueIso = parseShortVnDateToIso(
        pick(detectedHeader.mediaDueCol),
        fallbackYear
      );
      contentDueIso = parseShortVnDateToIso(
        pick(detectedHeader.contentDueCol),
        fallbackYear
      );
      statusRaw = pick(detectedHeader.statusCol);
      productLink = pick(detectedHeader.productLinkCol);
    } else if (hasFixDateColumn) {
      // Mẫu có cột FIX NGÀY ĐĂNG:
      // 0: Ngày đăng | 1: Fix ngày đăng | 2: Tuyến | 3: Nội dung | 4: Nền tảng | 5: Bài viết | 6: Format | 7: DL ảnh | 8: DL content | 9: Tình trạng | 10: Link SP
      const fixDate = parseShortVnDateToIso(cols[1] || "", fallbackYear);
      const origDate = parseShortVnDateToIso(cols[0] || "", fallbackYear);
      publishDateIso = fixDate ?? origDate;
      route = cols[2] || "";
      rawTitle = cols[3] || "";
      platform = cols[4] || "Facebook";
      caption = cols[5] || "";
      format = cols[6] || "Ảnh";
      mediaDueIso = parseShortVnDateToIso(cols[7] || "", fallbackYear);
      contentDueIso = parseShortVnDateToIso(cols[8] || "", fallbackYear);
      statusRaw = cols[9] || "";
      productLink = cols[10] || "";
    } else {
      // Mẫu chuẩn 1 cột ngày đăng:
      // 0: Ngày đăng | 1: Tuyến | 2: Nội dung | 3: Nền tảng | 4: Bài viết | 5: Format | 6: DL ảnh | 7: DL content | 8: Tình trạng | 9: Link SP
      publishDateIso = parseShortVnDateToIso(cols[0] || "", fallbackYear);
      route = cols[1] || "";
      rawTitle = cols[2] || "";
      platform = cols[3] || "Facebook";
      caption = cols[4] || "";
      format = cols[5] || "Ảnh";
      mediaDueIso = parseShortVnDateToIso(cols[6] || "", fallbackYear);
      contentDueIso = parseShortVnDateToIso(cols[7] || "", fallbackYear);
      statusRaw = cols[8] || "";
      productLink = cols[9] || "";
    }

    const fallbackCaptionHeadline = caption
      ? caption.split(/\r?\n/).find((l) => l.trim().length > 0) || ""
      : "";
    const title = (rawTitle || fallbackCaptionHeadline)
      .replace(/\s+/g, " ")
      .replace(/^-\s*/, "")
      .trim()
      .slice(0, 220);

    if (!title) continue;

    rows.push({
      publishDateIso,
      route: route.replace(/\s+/g, " ").trim(),
      title,
      platform: platform.replace(/\s+/g, " ").trim() || "Facebook",
      caption,
      format: format.replace(/\s+/g, " ").trim() || "Ảnh",
      mediaDueIso,
      contentDueIso,
      statusRaw: statusRaw.replace(/\s+/g, " ").trim() || undefined,
      productLink: productLink.trim(),
    });
  }

  return rows;
}
