import {
  countFilledScriptRows,
  normalizeMediaBriefItems,
  type MediaBriefItem,
} from "@/lib/media-brief";
import { normalizeTikTokEpisodeMeta } from "@/lib/tiktok-plan";
import {
  buildGoogleDrivePreviewEmbedUrl,
  extractGoogleDriveFileId,
  isGoogleDriveVideoUrl,
  isInlineUploadedMedia,
  isUploadedVideoAssetPath,
  isVideoMediaUrl,
} from "@/lib/inline-media";
import type { AssetLinkItem, TaskItem } from "@/types/crm";
import type { TaskType } from "@/generated/prisma/client";

export type OutputCategoryKey = "CONTENT" | "IMAGE" | "VIDEO" | "OTHER";
export type OutputCategoryFilter = "ALL" | OutputCategoryKey;
export type OutputReadinessFilter =
  | "ALL"
  | "HAS_OUTPUT"
  | "NEEDS_REVIEW"
  | "APPROVED_OR_DONE"
  | "REVISION_NEEDED"
  | "MISSING_OUTPUT";

export const OUTPUT_CATEGORY_META: Record<
  OutputCategoryKey,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    accentBorder: string;
  }
> = {
  CONTENT: {
    label: "Nội dung Content",
    shortLabel: "Content",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    accentBorder: "border-sky-200/80",
  },
  IMAGE: {
    label: "Ấn phẩm Ảnh",
    shortLabel: "Ảnh",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    accentBorder: "border-amber-200/80",
  },
  VIDEO: {
    label: "Video / Quay dựng",
    shortLabel: "Video",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    accentBorder: "border-violet-200/80",
  },
  OTHER: {
    label: "Web / Ads / Việc ngoài",
    shortLabel: "Khác",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    accentBorder: "border-slate-200",
  },
};

/** Phân loại đầu việc sang nhóm Output chính (Content, Ảnh, Video, Khác). */
export function getTaskOutputCategory(taskType: TaskType): OutputCategoryKey {
  if (
    taskType === "CONTENT_SOCIAL" ||
    taskType === "CONTENT_ADS" ||
    taskType === "CONTENT_WEB"
  ) {
    return "CONTENT";
  }
  if (taskType === "MEDIA_IMAGE") return "IMAGE";
  if (taskType === "MEDIA_VIDEO") return "VIDEO";
  return "OTHER";
}

/**
 * Chuyển đổi các URL ảnh trực tiếp hoặc link chia sẻ Google Drive sang URL
 * hiển thị được trực tiếp dưới dạng thumbnail xem trước.
 */
export function extractAssetPreviewImageUrl(rawUrl: string): string | null {
  const url = (rawUrl || "").trim();
  if (!url) return null;
  if (isGoogleDriveVideoUrl(url)) return null;

  if (isInlineUploadedMedia(url) || /^blob:/i.test(url)) {
    return url;
  }
  if (/\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i.test(url)) return url;
  if (/lh\d+\.googleusercontent\.com\//i.test(url)) return url;

  const driveFileMatch = url.match(
    /drive\.google\.com\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i
  );
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${driveFileMatch[1]}&sz=w1000`;
  }

  const driveIdParam = url.match(
    /drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i
  );
  if (driveIdParam?.[1]) {
    return `https://drive.google.com/thumbnail?id=${driveIdParam[1]}&sz=w1000`;
  }

  return null;
}

/**
 * Nhận diện media xem trước (cả ảnh lẫn video demo đã tải lên hoặc link .mp4/.webm/.mov).
 */
export function extractAssetPreviewMedia(
  rawUrl: string
): { url: string; mediaType: "IMAGE" | "VIDEO" } | null {
  const url = (rawUrl || "").trim();
  if (!url) return null;
  if (isGoogleDriveVideoUrl(url)) {
    const fileId = extractGoogleDriveFileId(url);
    return fileId
      ? { url: buildGoogleDrivePreviewEmbedUrl(fileId), mediaType: "VIDEO" }
      : null;
  }
  if (isVideoMediaUrl(url)) {
    return { url, mediaType: "VIDEO" };
  }
  const imageUrl = extractAssetPreviewImageUrl(url);
  if (imageUrl) {
    return { url: imageUrl, mediaType: "IMAGE" };
  }
  return null;
}

/** Rút gọn tên nguồn/nền tảng của link sản phẩm để hiển thị rõ ràng. */
export function getAssetDomainLabel(rawUrl: string): string {
  const url = (rawUrl || "").trim();
  if (!url) return "Link";
  if (isUploadedVideoAssetPath(url)) {
    return "Video tải lên";
  }
  if (isInlineUploadedMedia(url)) {
    return "Ảnh tải lên";
  }
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("drive.google.com")) return "Google Drive";
    if (host.includes("docs.google.com")) return "Google Docs";
    if (host.includes("canva.com")) return "Canva";
    if (host.includes("figma.com")) return "Figma";
    if (host.includes("facebook.com") || host.includes("fb.com")) return "Facebook";
    if (host.includes("tiktok.com")) return "TikTok";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "YouTube";
    if (host.includes("capcut.com")) return "CapCut";
    return host;
  } catch {
    return "Liên kết";
  }
}

export interface AnalyzedTaskOutput {
  category: OutputCategoryKey;
  hasCaption: boolean;
  hasDescription: boolean;
  demoAssets: AssetLinkItem[];
  finalAssets: AssetLinkItem[];
  publishedAssets: AssetLinkItem[];
  briefRefAssets: AssetLinkItem[];
  deliverableAssets: AssetLinkItem[];
  imagePreviews: Array<{ asset: AssetLinkItem; previewUrl: string }>;
  mediaPreviews: Array<{
    asset: AssetLinkItem;
    previewUrl: string;
    mediaType: "IMAGE" | "VIDEO";
  }>;
  mediaBriefItems: MediaBriefItem[];
  hasSubmittedOutput: boolean;
  unitLabel: string;
}

const NATURAL_FILENAME_COLLATOR = new Intl.Collator("vi", {
  numeric: true,
  sensitivity: "base",
});

/**
 * So sánh tên file / nhãn ảnh theo thứ tự số tự nhiên tăng dần:
 * 1.png < 2.png < 3.png < 10.png, 01-bia.jpg < 02-noi-dung.jpg, anh 1 < anh 2 < anh 10.
 */
export function compareFileNamesNaturally(aName: string, bName: string): number {
  const cleanA = (aName || "").trim();
  const cleanB = (bName || "").trim();
  const baseA = cleanA.replace(/\.[^.]+$/, "");
  const baseB = cleanB.replace(/\.[^.]+$/, "");
  const baseCmp = NATURAL_FILENAME_COLLATOR.compare(baseA, baseB);
  if (baseCmp !== 0) return baseCmp;
  return NATURAL_FILENAME_COLLATOR.compare(cleanA, cleanB);
}

const PREVIEW_KIND_PRIORITY: Record<string, number> = {
  FINAL: 0,
  DEMO: 1,
  PUBLISHED_LINK: 2,
  BRIEF_REF: 3,
};

export function compareAssetsInOrder(
  a: Pick<AssetLinkItem, "sortOrder" | "kind" | "createdAt" | "version">,
  b: Pick<AssetLinkItem, "sortOrder" | "kind" | "createdAt" | "version">
): number {
  const aHasSort =
    typeof a.sortOrder === "number" && Number.isFinite(a.sortOrder);
  const bHasSort =
    typeof b.sortOrder === "number" && Number.isFinite(b.sortOrder);
  if (aHasSort && bHasSort && a.sortOrder !== b.sortOrder) {
    return (a.sortOrder as number) - (b.sortOrder as number);
  }
  if (aHasSort !== bHasSort) {
    return aHasSort ? -1 : 1;
  }

  const kindDiff =
    (PREVIEW_KIND_PRIORITY[a.kind] ?? 9) - (PREVIEW_KIND_PRIORITY[b.kind] ?? 9);
  if (kindDiff !== 0) return kindDiff;

  const aTime = new Date(a.createdAt).getTime();
  const bTime = new Date(b.createdAt).getTime();
  if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
    return aTime - bTime;
  }
  return (a.version || 0) - (b.version || 0);
}

export function sortAssetsForDisplay(list: AssetLinkItem[]): AssetLinkItem[] {
  return [...list].sort(compareAssetsInOrder);
}

function isBriefAssetPostVisual(
  asset: AssetLinkItem,
  category: OutputCategoryKey,
  isMediaOrder?: boolean
): boolean {
  if (asset.kind !== "BRIEF_REF") return false;
  if (asset.label === "Ảnh / Thành phẩm bài viết") return true;
  if (isInlineUploadedMedia(asset.url) || isUploadedVideoAssetPath(asset.url)) {
    return true;
  }
  if (category === "CONTENT" && !isMediaOrder) return true;
  return false;
}

/**
 * Nguồn chuẩn duy nhất lấy danh sách AssetLink xem trước cho bài viết/output theo đúng thứ tự.
 * Tôn trọng `sortOrder` (kéo thả tùy chỉnh) trên mọi loại asset; nếu chưa có `sortOrder` thì giữ đúng
 * thứ tự upload tăng dần (`createdAt ASC`, `version ASC`), ưu tiên FINAL → DEMO → PUBLISHED_LINK → BRIEF_REF.
 */
export function getTaskPreviewAssets(
  task: Pick<TaskItem, "assets" | "taskType" | "isMediaOrder"> | null | undefined
): AssetLinkItem[] {
  if (!task || !Array.isArray(task.assets) || task.assets.length === 0) {
    return [];
  }
  const category = getTaskOutputCategory(task.taskType);
  const primaryCandidates: AssetLinkItem[] = [];
  const remainingBriefAssets: AssetLinkItem[] = [];

  for (const a of task.assets) {
    if (
      a.kind === "FINAL" ||
      a.kind === "DEMO" ||
      a.kind === "PUBLISHED_LINK" ||
      isBriefAssetPostVisual(a, category, task.isMediaOrder)
    ) {
      primaryCandidates.push(a);
    } else if (a.kind === "BRIEF_REF") {
      remainingBriefAssets.push(a);
    }
  }

  const orderedPrimary = sortAssetsForDisplay(primaryCandidates);
  const result: AssetLinkItem[] = [];
  const seen = new Set<string>();
  for (const a of orderedPrimary) {
    const cleaned = (a.url || "").trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(a);
  }

  const hasAnyPreviewMedia = result.some(
    (a) => extractAssetPreviewMedia(a.url) !== null
  );
  if (!hasAnyPreviewMedia && remainingBriefAssets.length > 0) {
    for (const a of sortAssetsForDisplay(remainingBriefAssets)) {
      const cleaned = (a.url || "").trim();
      if (!cleaned || seen.has(cleaned)) continue;
      if (extractAssetPreviewMedia(cleaned)) {
        seen.add(cleaned);
        result.push(a);
      }
    }
  }

  return result;
}

/**
 * Nguồn chuẩn duy nhất lấy danh sách URL media xem trước cho bài viết/output.
 * Đảm bảo đồng bộ 100% số lượng & thứ tự ảnh giữa Khung Viết bài, Output Check và Task Drawer.
 */
export function getTaskPreviewMediaUrls(
  task: Pick<TaskItem, "assets" | "taskType" | "isMediaOrder"> | null | undefined
): string[] {
  return getTaskPreviewAssets(task).map((a) => a.url.trim());
}

/** Phân tích toàn diện sản phẩm đầu ra (caption, asset demo/final/đã đăng, ảnh xem trước). */
export function analyzeTaskOutputs(task: TaskItem): AnalyzedTaskOutput {
  const category = getTaskOutputCategory(task.taskType);
  const caption = (task.caption || "").trim();
  const description = (task.description || "").trim();
  const assets = task.assets ?? [];

  const finalAssets = sortAssetsForDisplay(
    assets.filter((a) => a.kind === "FINAL")
  );
  const publishedAssets = sortAssetsForDisplay(
    assets.filter((a) => a.kind === "PUBLISHED_LINK")
  );
  const demoAssets = sortAssetsForDisplay(
    assets.filter((a) => a.kind === "DEMO")
  );
  const promotedBriefAssets = sortAssetsForDisplay(
    assets.filter((a) => isBriefAssetPostVisual(a, category, task.isMediaOrder))
  );
  const briefRefAssets = sortAssetsForDisplay(
    assets.filter(
      (a) =>
        a.kind === "BRIEF_REF" &&
        !isBriefAssetPostVisual(a, category, task.isMediaOrder)
    )
  );
  const deliverableAssets = sortAssetsForDisplay([
    ...finalAssets,
    ...demoAssets,
    ...publishedAssets,
    ...promotedBriefAssets,
  ]);

  const seenPreviewUrls = new Set<string>();
  const imagePreviews: Array<{ asset: AssetLinkItem; previewUrl: string }> = [];
  const mediaPreviews: Array<{
    asset: AssetLinkItem;
    previewUrl: string;
    mediaType: "IMAGE" | "VIDEO";
  }> = [];
  for (const asset of deliverableAssets) {
    const media = extractAssetPreviewMedia(asset.url);
    if (media && !seenPreviewUrls.has(media.url)) {
      seenPreviewUrls.add(media.url);
      mediaPreviews.push({
        asset,
        previewUrl: media.url,
        mediaType: media.mediaType,
      });
      if (media.mediaType === "IMAGE") {
        imagePreviews.push({ asset, previewUrl: media.url });
      }
    }
  }

  const mediaBriefItems = normalizeMediaBriefItems(task.mediaBriefItemsJson);
  const tiktokMeta = task.tiktokMetaJson
    ? normalizeTikTokEpisodeMeta(task.tiktokMetaJson)
    : null;
  const hasTikTokOutput = Boolean(
    tiktokMeta &&
      (tiktokMeta.hook.trim() ||
        tiktokMeta.storyline.trim() ||
        mediaBriefItems.some((it) => countFilledScriptRows(it) > 0))
  );
  const hasProductLink = Boolean((task.productLink || "").trim());
  const hasSubmittedOutput =
    caption.length > 0 ||
    deliverableAssets.length > 0 ||
    hasProductLink ||
    hasTikTokOutput;

  const unitLabel =
    category === "IMAGE"
      ? "ảnh"
      : category === "VIDEO"
        ? "video"
        : category === "CONTENT"
          ? "bài"
          : task.taskType === "SEEDING_SUPPORT"
            ? "lượt"
            : "sản phẩm";

  return {
    category,
    hasCaption: caption.length > 0,
    hasDescription: description.length > 0,
    demoAssets,
    finalAssets,
    publishedAssets,
    briefRefAssets,
    deliverableAssets,
    imagePreviews,
    mediaPreviews,
    mediaBriefItems,
    hasSubmittedOutput,
    unitLabel,
  };
}

export interface MediaOrderAssetSplit {
  /** Bản demo / ảnh mẫu / link tư liệu do người order đính kèm trên đơn Media */
  orderReferenceAssets: AssetLinkItem[];
  /** Bản demo / ảnh đính kèm trên bài viết gốc (nếu đơn Media tạo từ bài viết) */
  parentReferenceAssets: AssetLinkItem[];
  /** Thành phẩm (Demo / Final / Link đăng) do Media sản xuất và nộp lên */
  mediaDeliverableAssets: AssetLinkItem[];
}

/**
 * Tách rõ 3 nhóm tệp đính kèm trên một đơn Order Media (tương thích cả đơn cũ lẫn đơn mới):
 * 1) `orderReferenceAssets`: mọi `BRIEF_REF`, cộng thêm `DEMO` do người order (khác PIC Media)
 *    tải lên hoặc gắn ngay thời điểm tạo đơn (cứu dữ liệu đơn cũ tạo qua mục Nâng cao).
 * 2) `parentReferenceAssets`: ảnh demo / tư liệu từ bài viết gốc (`task.parentTask.assets`).
 * 3) `mediaDeliverableAssets`: thành phẩm Media thực sự nộp lên (`FINAL`, `PUBLISHED_LINK`, và `DEMO` của Media).
 */
export function splitMediaOrderAssets(
  task: Pick<
    TaskItem,
    "assets" | "requester" | "assignee" | "assignees" | "createdAt" | "parentTask"
  >
): MediaOrderAssetSplit {
  const requesterId = task.requester?.id || "";
  const assigneeIdSet = new Set<string>();
  if (task.assignee?.id) assigneeIdSet.add(task.assignee.id);
  if (Array.isArray(task.assignees)) {
    for (const entry of task.assignees) {
      const uid = entry.user?.id || entry.userId;
      if (uid) assigneeIdSet.add(uid);
    }
  }
  const requesterIsAssignee = Boolean(requesterId && assigneeIdSet.has(requesterId));
  const taskCreatedMs = new Date(task.createdAt).getTime();

  const orderReferenceAssets: AssetLinkItem[] = [];
  const mediaDeliverableAssets: AssetLinkItem[] = [];
  const seenOrderUrls = new Set<string>();

  for (const asset of sortAssetsForDisplay(task.assets ?? [])) {
    const uploaderId = asset.createdBy?.id || asset.createdById || "";
    const assetCreatedMs = new Date(asset.createdAt).getTime();
    const attachedAtCreation =
      !Number.isNaN(taskCreatedMs) &&
      !Number.isNaN(assetCreatedMs) &&
      Math.abs(assetCreatedMs - taskCreatedMs) <= 15_000;

    const isRequesterDemoRef =
      asset.kind === "DEMO" &&
      ((Boolean(uploaderId) && uploaderId === requesterId && !requesterIsAssignee) ||
        attachedAtCreation);

    if (asset.kind === "BRIEF_REF" || isRequesterDemoRef) {
      orderReferenceAssets.push(asset);
      if (asset.url?.trim()) seenOrderUrls.add(asset.url.trim());
    } else {
      mediaDeliverableAssets.push(asset);
    }
  }

  const parentReferenceAssets: AssetLinkItem[] = [];
  const parentRaw = task.parentTask?.assets ?? [];
  for (const asset of sortAssetsForDisplay(parentRaw)) {
    const cleaned = (asset.url || "").trim();
    if (!cleaned || seenOrderUrls.has(cleaned)) continue;
    seenOrderUrls.add(cleaned);
    parentReferenceAssets.push(asset);
  }

  return {
    orderReferenceAssets,
    parentReferenceAssets,
    mediaDeliverableAssets,
  };
}

/** Sắp xếp ưu tiên đầu việc chờ duyệt và đầu việc đã nộp output lên đầu để Leader check nhanh. */
export function sortTasksForOutputCheck(tasks: TaskItem[]): TaskItem[] {
  const getPriorityScore = (t: TaskItem): number => {
    if (t.status === "WAITING_APPROVAL" || t.status === "REQUESTER_REVIEW") {
      return 5;
    }
    if (t.status === "BRIEF_REVIEW") return 4;
    if (t.status === "REVISION_NEEDED") return 3;
    const analyzed = analyzeTaskOutputs(t);
    if (analyzed.hasSubmittedOutput) return 2;
    return 1;
  };

  return [...tasks].sort((a, b) => {
    const scoreDiff = getPriorityScore(b) - getPriorityScore(a);
    if (scoreDiff !== 0) return scoreDiff;
    const aTime = new Date(
      a.submittedAt ?? a.completedAt ?? a.approvedAt ?? a.createdAt
    ).getTime();
    const bTime = new Date(
      b.submittedAt ?? b.completedAt ?? b.approvedAt ?? b.createdAt
    ).getTime();
    return bTime - aTime;
  });
}
