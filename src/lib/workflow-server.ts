import crypto from "node:crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildTaskVisibilityWhere } from "@/lib/permissions";
import { safeDeleteBlobUrls } from "@/lib/blob-storage";
import {
  buildAssetImagePath,
  buildUploadedVideoAssetPath,
  extractUploadedVideoAssetId,
} from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
import type { AuthUser } from "@/lib/auth";
import type {
  AssetKind,
  Prisma,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "@/generated/prisma/client";

const PG_INT4_MAX = 2_147_483_647;

export const VALID_TASK_STATUSES = new Set<TaskStatus>([
  "DRAFT",
  "BRIEF_REVIEW",
  "IN_PROGRESS",
  "REQUESTER_REVIEW",
  "WAITING_APPROVAL",
  "REVISION_NEEDED",
  "APPROVED_FINAL",
  "PUBLISHED",
  "DONE",
]);

export const VALID_TASK_TYPES = new Set<TaskType>([
  "CONTENT_SOCIAL",
  "CONTENT_ADS",
  "CONTENT_WEB",
  "MEDIA_IMAGE",
  "MEDIA_VIDEO",
  "WEB_SEO",
  "ADS_CAMPAIGN",
  "SEEDING_SUPPORT",
  "OTHER",
]);

export const VALID_TASK_PRIORITIES = new Set<TaskPriority>([
  "LOW",
  "NORMAL",
  "HIGH",
  "URGENT",
]);

/**
 * Điều kiện Prisma chuẩn cho các đơn Media đang chờ `user` kiểm tra vòng 1 (`REQUESTER_REVIEW`).
 * Khớp 100% với `getRound1ReviewerIds` / `canUserReviewRound1` trong `src/lib/workflow.ts`:
 * - Task ở trạng thái `REQUESTER_REVIEW`, chưa bị xóa/lưu trữ, là sản phẩm Media.
 * - `user` không phải người trực tiếp thực hiện đơn này.
 * - `user` là Người đặt đơn (`requesterId`) HOẶC PIC bài viết gốc (`parentTask.assigneeId` / `assignees`,
 *   hoặc `parentTask.requesterId` CHỈ KHI `parentTask` chưa gán ai).
 */
export function buildMemberRound1ReviewWhere(
  userId: string
): Prisma.TaskWhereInput {
  return {
    deletedAt: null,
    archivedAt: null,
    status: "REQUESTER_REVIEW",
    OR: [
      { isMediaOrder: true },
      { taskType: { in: ["MEDIA_IMAGE", "MEDIA_VIDEO"] } },
    ],
    NOT: {
      OR: [
        { assigneeId: userId },
        { assignees: { some: { userId } } },
      ],
    },
    AND: [
      {
        OR: [
          { requesterId: userId },
          {
            parentTask: {
              OR: [
                { assigneeId: userId },
                { assignees: { some: { userId } } },
                {
                  AND: [
                    { assigneeId: null },
                    { assignees: { none: {} } },
                    { requesterId: userId },
                  ],
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

/**
 * Đếm đồng bộ số badge sidebar cho cả `layout.tsx` và `GET /api/notifications`:
 * - LEADER: đếm `WAITING_APPROVAL` + `BRIEF_REVIEW` (KHÔNG gồm `REQUESTER_REVIEW`) và số Đơn Ngoài Team chờ tiếp nhận.
 * - MEMBER (không chuyên trách sản xuất Media): đếm đơn `REQUESTER_REVIEW` chờ chính mình check vòng 1.
 */
export async function getSidebarBadgeCounts(user: AuthUser): Promise<{
  pendingReviewsCount: number;
  pendingExternalOrdersCount: number;
}> {
  if (user.role === "LEADER") {
    const [pendingReviewsCount, pendingExternalOrdersCount] = await Promise.all([
      prisma.task.count({
        where: {
          AND: [
            buildTaskVisibilityWhere(user),
            { archivedAt: null, isTrackingOnly: false },
            { status: { in: ["WAITING_APPROVAL", "BRIEF_REVIEW"] } },
          ],
        },
      }),
      prisma.task.count({
        where: {
          deletedAt: null,
          archivedAt: null,
          isOutsideDepartment: true,
          status: { notIn: ["DONE", "PUBLISHED"] },
          OR: [
            { status: "BRIEF_REVIEW" },
            { AND: [{ assigneeId: null }, { assignees: { none: {} } }] },
          ],
        },
      }),
    ]);
    return { pendingReviewsCount, pendingExternalOrdersCount };
  }

  const pendingReviewsCount = await prisma.task.count({
    where: buildMemberRound1ReviewWhere(user.id),
  });
  return { pendingReviewsCount, pendingExternalOrdersCount: 0 };
}

/**
 * Phân tích ngày/giờ tùy chọn an toàn, trả về `{ ok: false }` thay vì `Invalid Date` gây lỗi 500 ở Prisma / Intl.
 */
export function parseOptionalDate(
  raw: unknown
): { ok: true; date: Date | null } | { ok: false } {
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, date: null };
  }
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(d.getTime())) {
    return { ok: false };
  }
  return { ok: true, date: d };
}

/**
 * Phân tích số nguyên an toàn chống `NaN` và tràn PostgreSQL `INT4`.
 */
export function parseSafeInt(
  raw: unknown,
  options: { min?: number; max?: number; fallback?: number } = {}
): { ok: true; value: number } | { ok: false } {
  const min = options.min ?? 0;
  const max = Math.min(options.max ?? PG_INT4_MAX, PG_INT4_MAX);
  if (raw === null || raw === undefined || raw === "") {
    if (options.fallback !== undefined) {
      return { ok: true, value: Math.max(min, Math.min(max, options.fallback)) };
    }
    return { ok: false };
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    return { ok: false };
  }
  const rounded = Math.round(n);
  if (rounded < min || rounded > max) {
    return { ok: false };
  }
  return { ok: true, value: rounded };
}

/**
 * Chỉ chấp nhận đường dẫn nội bộ tương đối an toàn (bắt đầu bằng đúng 1 dấu `/`, không cho `//evil.com` hay `javascript:`).
 */
export function sanitizeInternalPath(
  raw: unknown,
  fallback: string
): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text && /^\/(?!\/)/.test(text) && !/[\r\n]/.test(text)) {
    return text.slice(0, 500);
  }
  return fallback;
}

/**
 * Chuẩn hóa URL tài nguyên bên ngoài an toàn (`http:` / `https:`), tự thêm `https://` nếu user dán domain trần (vd: `drive.google.com/...`).
 * Trả `null` với mọi scheme nguy hiểm (`javascript:`, `data:`, `vbscript:`, `file:`...).
 */
export function normalizeSafeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return null;
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasExplicitScheme
    ? trimmed
    : /^[^/\s]+\.[^/\s]+/.test(trimmed)
      ? `https://${trimmed}`
      : "";
  if (!candidate) return null;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Chặn SSRF cơ bản khi server thực hiện `fetch()` ra ngoài:
 * chỉ cho phép `https:` (hoặc `http:` công khai) và chặn loopback, private RFC1918, link-local / cloud metadata.
 */
export function isSafePublicOutboundUrl(
  raw: string,
  options?: { allowedDomains?: string[]; requireHttps?: boolean }
): boolean {
  try {
    const u = new URL(raw.trim());
    if (options?.requireHttps) {
      if (u.protocol !== "https:") return false;
    } else if (u.protocol !== "https:" && u.protocol !== "http:") {
      return false;
    }

    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::1" ||
      host === "[::1]" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd")
    ) {
      return false;
    }

    // Chặn IPv4 nội bộ & cloud metadata (169.254.169.254)
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }

    if (options?.allowedDomains && options.allowedDomains.length > 0) {
      return options.allowedDomains.some(
        (d) => host === d || host.endsWith(`.${d}`)
      );
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Chỉ xóa các URL Vercel Blob thực sự không còn bản ghi `UploadedVideoAsset` nào tham chiếu,
 * tránh xóa nhầm tệp Blob đang được bài viết cha hoặc bài viết chuyển tiếp dùng chung.
 */
export async function cleanupUnreferencedBlobUrls(
  urls: Array<string | null | undefined>
): Promise<void> {
  const uniqueUrls = Array.from(
    new Set(
      urls
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u) => u.trim())
    )
  );
  if (uniqueUrls.length === 0) return;

  const stillReferenced = await prisma.uploadedVideoAsset.findMany({
    where: { blobUrl: { in: uniqueUrls } },
    select: { blobUrl: true },
  });
  const referencedSet = new Set(
    stillReferenced
      .map((r) => r.blobUrl?.trim())
      .filter((u): u is string => Boolean(u))
  );
  const unreferenced = uniqueUrls.filter((u) => !referencedSet.has(u));
  if (unreferenced.length > 0) {
    await safeDeleteBlobUrls(unreferenced);
  }
}

/**
 * Xóa vĩnh viễn danh sách `Task` khớp điều kiện `where` kèm dọn nền các tệp Vercel Blob
 * thuộc `UploadedVideoAsset` của các task đó nếu không còn tham chiếu nào khác.
 */
export async function purgeTasksWithBlobCleanup(
  where: Prisma.TaskWhereInput
): Promise<number> {
  const linkedVideos = await prisma.uploadedVideoAsset.findMany({
    where: {
      task: where,
      blobUrl: { not: null },
    },
    select: { blobUrl: true },
  });
  const candidateBlobUrls = linkedVideos
    .map((v) => v.blobUrl)
    .filter((u): u is string => Boolean(u));

  const deleted = await prisma.task.deleteMany({ where });

  if (candidateBlobUrls.length > 0) {
    const runCleanup = async () => {
      try {
        await cleanupUnreferencedBlobUrls(candidateBlobUrls);
      } catch {
        // Bỏ qua lỗi dọn nền
      }
    };
    try {
      after(runCleanup);
    } catch {
      await runCleanup();
    }
  }

  return deleted.count;
}

function buildVideoDedupSignature(v: {
  blobUrl: string | null;
  fileName: string | null;
  sizeBytes: number;
  mimeType: string;
  durationSec: number | null;
}): string {
  if (v.blobUrl) return `blob:${v.blobUrl.trim()}`;
  return `meta:${v.fileName || ""}:${v.sizeBytes}:${v.mimeType}:${v.durationSec ?? ""}`;
}

/**
 * Nhân bản an toàn một `UploadedVideoAsset` sang `AssetLink` mới gắn với `targetTaskId`:
 * - Nếu video lưu trên Vercel Blob: chia sẻ cùng `blobUrl` (0 tốn dung lượng nhân đôi) + khóa an toàn bằng ref-count khi xóa.
 * - Nếu video lưu theo mảnh DB: sao chép các mảnh `UploadedVideoChunk` độc lập để xóa task gốc KHÔNG làm hỏng (404) bài đích.
 */
export async function cloneUploadedVideoAssetForLink(params: {
  sourceVideoId: string;
  targetTaskId: string;
  kind: AssetKind;
  label: string;
  version: number;
  sortOrder: number;
  createdById: string;
  existingVideoSigs?: Set<string>;
}): Promise<{ assetLinkId: string; videoId: string; url: string } | null> {
  const source = await prisma.uploadedVideoAsset.findUnique({
    where: { id: params.sourceVideoId },
    select: {
      id: true,
      uploaderId: true,
      mimeType: true,
      fileName: true,
      sizeBytes: true,
      chunkCount: true,
      blobUrl: true,
      width: true,
      height: true,
      durationSec: true,
      chunks: {
        orderBy: { chunkIndex: "asc" },
        select: { chunkIndex: true, sizeBytes: true, data: true },
      },
    },
  });
  if (!source) return null;

  const sig = buildVideoDedupSignature(source);
  if (params.existingVideoSigs?.has(sig)) {
    return null;
  }

  const newAssetLinkId = generateInlineMediaId("ast");
  const newVideoId = `vid_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const newUrl = buildUploadedVideoAssetPath(newVideoId);

  const hasBlob = Boolean(source.blobUrl);
  await prisma.$transaction([
    prisma.assetLink.create({
      data: {
        id: newAssetLinkId,
        taskId: params.targetTaskId,
        kind: params.kind,
        label: params.label || source.fileName || "Video Demo",
        url: newUrl,
        version: params.version,
        sortOrder: params.sortOrder,
        createdById: params.createdById,
      },
      select: { id: true },
    }),
    prisma.uploadedVideoAsset.create({
      data: {
        id: newVideoId,
        taskId: params.targetTaskId,
        assetLinkId: newAssetLinkId,
        uploaderId: source.uploaderId,
        mimeType: source.mimeType,
        fileName: source.fileName,
        sizeBytes: source.sizeBytes,
        chunkCount: hasBlob ? 0 : source.chunks.length,
        blobUrl: source.blobUrl,
        width: source.width,
        height: source.height,
        durationSec: source.durationSec,
        chunks:
          !hasBlob && source.chunks.length > 0
            ? {
                create: source.chunks.map((c) => ({
                  chunkIndex: c.chunkIndex,
                  sizeBytes: c.sizeBytes,
                  data: c.data,
                })),
              }
            : undefined,
      },
      select: { id: true },
    }),
  ]);

  params.existingVideoSigs?.add(sig);
  return { assetLinkId: newAssetLinkId, videoId: newVideoId, url: newUrl };
}

/**
 * Đồng bộ thành phẩm từ đơn con (Media Order) sang bài viết / task cha (`parentTaskId`)
 * khi kiểm tra vòng 1 đạt hoặc Leader duyệt Final, chống trùng cả ảnh inline, link ngoài và video upload.
 */
export async function syncMediaDeliverablesToParentTask(params: {
  childTaskId: string;
  childCode: string;
  childRequesterId: string;
  childCreatedAt: Date;
  childAssigneeIds: Set<string>;
  parentTaskId: string;
}): Promise<number> {
  const [childAssets, parentAssets] = await Promise.all([
    prisma.assetLink.findMany({
      where: { taskId: params.childTaskId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { version: "asc" }],
      select: {
        id: true,
        kind: true,
        label: true,
        url: true,
        inlineData: true,
        createdById: true,
        createdAt: true,
      },
    }),
    prisma.assetLink.findMany({
      where: { taskId: params.parentTaskId },
      select: {
        url: true,
        inlineData: true,
        sortOrder: true,
        version: true,
        kind: true,
        uploadedVideo: {
          select: {
            blobUrl: true,
            fileName: true,
            sizeBytes: true,
            mimeType: true,
            durationSec: true,
          },
        },
      },
    }),
  ]);

  const requesterIsAssignee = params.childAssigneeIds.has(params.childRequesterId);
  const taskCreatedMs = params.childCreatedAt.getTime();
  const deliverables = childAssets.filter((a) => {
    if (a.kind === "BRIEF_REF") return false;
    if (a.kind === "FINAL" || a.kind === "PUBLISHED_LINK") return true;
    const attachedAtCreation =
      Math.abs(a.createdAt.getTime() - taskCreatedMs) <= 15_000;
    const isRequesterDemoRef =
      a.kind === "DEMO" &&
      ((a.createdById === params.childRequesterId && !requesterIsAssignee) ||
        attachedAtCreation);
    return !isRequesterDemoRef;
  });

  if (deliverables.length === 0) return 0;

  const existingParentUrls = new Set(parentAssets.map((a) => a.url.trim()));
  const existingParentInline = new Set(
    parentAssets
      .map((a) => a.inlineData)
      .filter((d): d is string => Boolean(d))
  );
  const existingParentVideoSigs = new Set(
    parentAssets
      .map((a) => (a.uploadedVideo ? buildVideoDedupSignature(a.uploadedVideo) : null))
      .filter((s): s is string => Boolean(s))
  );

  let nextParentSort =
    parentAssets.reduce(
      (max, a) =>
        typeof a.sortOrder === "number" ? Math.max(max, a.sortOrder) : max,
      -1
    ) + 1;
  let nextFinalVer = parentAssets.filter((a) => a.kind === "FINAL").length;

  const assetsToSync: Prisma.AssetLinkCreateManyInput[] = [];
  let syncedCount = 0;

  for (const asset of deliverables) {
    const label = asset.label || `Thành phẩm Media (${params.childCode})`;
    const targetKind: AssetKind =
      asset.kind === "PUBLISHED_LINK" ? "PUBLISHED_LINK" : "FINAL";

    if (asset.inlineData) {
      if (existingParentInline.has(asset.inlineData)) continue;
      existingParentInline.add(asset.inlineData);
      const newInlineId = generateInlineMediaId("ast");
      nextFinalVer += 1;
      assetsToSync.push({
        id: newInlineId,
        taskId: params.parentTaskId,
        kind: "FINAL",
        label,
        url: buildAssetImagePath(newInlineId),
        inlineData: asset.inlineData,
        version: nextFinalVer,
        sortOrder: nextParentSort++,
        createdById: asset.createdById,
      });
      continue;
    }

    const cleanUrl = asset.url.trim();
    if (!cleanUrl || existingParentUrls.has(cleanUrl)) continue;

    const uploadedVideoId = extractUploadedVideoAssetId(cleanUrl);
    if (uploadedVideoId) {
      const cloned = await cloneUploadedVideoAssetForLink({
        sourceVideoId: uploadedVideoId,
        targetTaskId: params.parentTaskId,
        kind: targetKind,
        label,
        version: nextFinalVer + 1,
        sortOrder: nextParentSort,
        createdById: asset.createdById,
        existingVideoSigs: existingParentVideoSigs,
      });
      if (cloned) {
        nextFinalVer += 1;
        nextParentSort += 1;
        existingParentUrls.add(cloned.url);
        syncedCount += 1;
      }
      continue;
    }

    existingParentUrls.add(cleanUrl);
    nextFinalVer += 1;
    assetsToSync.push({
      taskId: params.parentTaskId,
      kind: targetKind,
      label,
      url: cleanUrl,
      version: nextFinalVer,
      sortOrder: nextParentSort++,
      createdById: asset.createdById,
    });
  }

  if (assetsToSync.length > 0) {
    await prisma.assetLink.createMany({ data: assetsToSync });
    syncedCount += assetsToSync.length;
  }

  return syncedCount;
}
