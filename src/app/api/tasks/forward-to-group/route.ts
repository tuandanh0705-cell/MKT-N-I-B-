import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  buildTaskVisibilityWhere,
  canAccessProject,
  canAccessTask,
  canManageProject,
  getAccessibleProjectIds,
} from "@/lib/permissions";
import {
  NO_PROJECT_SLUG,
  getProjectCodePrefix,
  isNoProjectSlug,
} from "@/lib/constants";
import { recordActivity } from "@/lib/activity";
import { TASK_CARD_INCLUDE, sanitizeTasksAssets } from "@/lib/task-queries";
import {
  buildAssetImagePath,
  extractUploadedVideoAssetId,
  isDataImageUri,
} from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
import { cloneUploadedVideoAssetForLink } from "@/lib/workflow-server";
import {
  PROJECT_CHANNEL_META,
  getProjectEnabledChannels,
  isTaskInChannel,
} from "@/lib/tiktok-plan";
import type { AssetKind, Prisma, TaskStatus } from "@/generated/prisma/client";

/**
 * GET /api/tasks/forward-to-group?targetProjectId=...&sourceProjectId=...&q=...
 * - Chiều Kéo về (Pull): liệt kê các bài viết nội dung từ các dự án khác (và các nền tảng khác trong cùng dự án)
 *   có thể chuyển tiếp sang Group & Seeding của `targetProjectId`, kèm trạng thái `alreadyForwarded`.
 * - Chiều Đẩy đi (Push): truyền `sourceTaskId=...` để biết bài này đã được chuyển tiếp sang dự án nào rồi.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const targetProjectId = (searchParams.get("targetProjectId") || "").trim();
  const sourceProjectId = (searchParams.get("sourceProjectId") || "").trim();
  const singleSourceTaskId = (searchParams.get("sourceTaskId") || "").trim();
  const q = (searchParams.get("q") || "").trim();

  const accessibleProjectIds = await getAccessibleProjectIds(user);

  // Mode 1: Kiểm tra 1 bài viết nguồn đã được chuyển tiếp sang những dự án nào (dùng cho modal Đẩy đi)
  if (singleSourceTaskId) {
    const allowed = await canAccessTask(user, singleSourceTaskId);
    if (!allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền xem bài viết này." },
        { status: 403 }
      );
    }
    const existingClones = await prisma.task.findMany({
      where: {
        sourceTaskId: singleSourceTaskId,
        deletedAt: null,
        ...(accessibleProjectIds !== null
          ? { projectId: { in: accessibleProjectIds } }
          : {}),
      },
      select: {
        id: true,
        code: true,
        projectId: true,
        platform: true,
      },
    });
    const forwardedProjectIds = Array.from(
      new Set(
        existingClones
          .filter((c) => c.platform.toLowerCase().includes("group") || c.platform.toLowerCase().includes("seeding"))
          .map((c) => c.projectId)
      )
    );
    return NextResponse.json({ forwardedProjectIds });
  }

  // Mode 2: Lấy danh sách bài viết để kéo vào Group & Seeding của `targetProjectId`
  if (!targetProjectId) {
    return NextResponse.json(
      { error: "Thiếu mã dự án đích (targetProjectId)." },
      { status: 400 }
    );
  }

  const canTarget = await canAccessProject(user, targetProjectId);
  if (!canTarget) {
    return NextResponse.json(
      { error: "Bạn không có quyền thao tác trên dự án đích này." },
      { status: 403 }
    );
  }

  const visibilityWhere = buildTaskVisibilityWhere(
    user,
    sourceProjectId || undefined
  );

  const searchFilter: Prisma.TaskWhereInput = q
    ? {
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
          { caption: { contains: q, mode: "insensitive" } },
        ],
      }
    : {};

  const [candidates, alreadyClonedRows, targetProj] = await Promise.all([
    prisma.task.findMany({
      where: {
        AND: [
          visibilityWhere,
          {
            deletedAt: null,
            archivedAt: null,
            isMediaOrder: false,
            taskType: {
              in: [
                "CONTENT_SOCIAL",
                "CONTENT_ADS",
                "CONTENT_WEB",
                "SEEDING_SUPPORT",
              ],
            },
          },
          ...(q ? [searchFilter] : []),
        ],
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 120,
      select: {
        id: true,
        code: true,
        title: true,
        caption: true,
        platform: true,
        postFormat: true,
        contentAngle: true,
        status: true,
        isAired: true,
        projectId: true,
        createdAt: true,
        updatedAt: true,
        project: {
          select: {
            id: true,
            slug: true,
            name: true,
            color: true,
          },
        },
        _count: {
          select: {
            assets: true,
            childTasks: true,
          },
        },
      },
    }),
    prisma.task.findMany({
      where: {
        projectId: targetProjectId,
        deletedAt: null,
        sourceTaskId: { not: null },
      },
      select: {
        sourceTaskId: true,
        code: true,
        platform: true,
      },
    }),
    prisma.project.findUnique({
      where: { id: targetProjectId },
      select: { overviewJson: true },
    }),
  ]);

  const targetEnabledChannels = getProjectEnabledChannels(targetProj?.overviewJson);
  const alreadyMap = new Map<string, string>();
  for (const row of alreadyClonedRows) {
    if (!row.sourceTaskId) continue;
    const isGroupCopy =
      row.platform.toLowerCase().includes("group") ||
      row.platform.toLowerCase().includes("seeding") ||
      isTaskInChannel(
        { platform: row.platform },
        "GROUP_SEEDING",
        [...targetEnabledChannels, "GROUP_SEEDING"]
      );
    if (isGroupCopy) {
      alreadyMap.set(row.sourceTaskId, row.code);
    }
  }

  const items = candidates
    .filter((t) => {
      // Bỏ qua các bài đã nằm sẵn trong Group & Seeding của chính dự án đích
      if (t.projectId === targetProjectId) {
        const isAlreadyInTargetGroup = isTaskInChannel(
          { platform: t.platform },
          "GROUP_SEEDING",
          [...targetEnabledChannels, "GROUP_SEEDING"]
        );
        if (isAlreadyInTargetGroup) return false;
      }
      return true;
    })
    .map((t) => ({
      id: t.id,
      code: t.code,
      title: t.title,
      captionPreview: (t.caption || "").trim().slice(0, 220),
      hasCaption: Boolean(t.caption?.trim()),
      platform: t.platform,
      postFormat: t.postFormat,
      contentAngle: t.contentAngle,
      status: t.status,
      isAired: t.isAired,
      assetsCount: t._count.assets,
      mediaOrdersCount: t._count.childTasks,
      project: {
        id: t.project.id,
        slug: t.project.slug,
        name: t.project.name,
        color: t.project.color,
      },
      alreadyForwardedCode: alreadyMap.get(t.id) ?? null,
      updatedAt: t.updatedAt.toISOString(),
    }));

  return NextResponse.json({ items });
}

/**
 * POST /api/tasks/forward-to-group
 * Chuyển tiếp (nhân bản độc lập — Phương án A) 1 hoặc nhiều bài viết từ bất kỳ dự án/nền tảng nào
 * sang nền tảng Group & Seeding của 1 hoặc nhiều dự án đích.
 * - Mang đầy đủ tiêu đề, caption, tuyến bài, format, và 100% ảnh/ấn phẩm (kể cả từ Media Order con).
 * - Giữ nguyên trạng thái Đã duyệt Final nếu bài gốc đã duyệt/đăng.
 * - Tự động bật nền tảng Group & Seeding ở dự án đích nếu chưa bật.
 * - Chống chuyển trùng (bỏ qua nếu bài nguồn đã có bản sao ở Group & Seeding của dự án đích).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();

    const rawSourceIds: string[] = Array.isArray(body.sourceTaskIds)
      ? body.sourceTaskIds.map((x: unknown) => String(x ?? "").trim()).filter(Boolean)
      : body.sourceTaskId
        ? [String(body.sourceTaskId).trim()].filter(Boolean)
        : [];
    const sourceTaskIds = Array.from(new Set(rawSourceIds)).slice(0, 30);

    const rawTargetProjectIds: string[] = Array.isArray(body.targetProjectIds)
      ? body.targetProjectIds.map((x: unknown) => String(x ?? "").trim()).filter(Boolean)
      : body.targetProjectId
        ? [String(body.targetProjectId).trim()].filter(Boolean)
        : [];
    const targetProjectIds = Array.from(new Set(rawTargetProjectIds)).slice(0, 15);

    const preserveApprovedStatus = body.preserveApprovedStatus !== false;

    if (sourceTaskIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 bài viết để chuyển tiếp." },
        { status: 400 }
      );
    }
    if (targetProjectIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 dự án đích." },
        { status: 400 }
      );
    }

    // Kiểm tra quyền quản trị (Cấp 1 Leader hoặc Cấp 2 Người phụ trách dự án) cho toàn bộ dự án đích
    if (user.role !== "LEADER") {
      const manageChecks = await Promise.all(
        targetProjectIds.map((pid) => canManageProject(user, pid))
      );
      if (manageChecks.some((ok) => !ok)) {
        return NextResponse.json(
          {
            error:
              "Chỉ Leader / Admin hoặc Người phụ trách dự án đích mới có quyền chuyển tiếp bài viết sang Group & Seeding.",
          },
          { status: 403 }
        );
      }
    }

    const [sourceTasks, targetProjects] = await Promise.all([
      prisma.task.findMany({
        where: {
          AND: [
            { id: { in: sourceTaskIds }, deletedAt: null },
            buildTaskVisibilityWhere(user),
          ],
        },
        include: {
          project: { select: { id: true, slug: true, name: true, color: true } },
          assets: {
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              kind: true,
              label: true,
              url: true,
              inlineData: true,
              version: true,
              sortOrder: true,
            },
          },
          childTasks: {
            where: { deletedAt: null },
            select: {
              id: true,
              title: true,
              assets: {
                where: { kind: { in: ["FINAL", "DEMO", "PUBLISHED_LINK"] } },
                orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
                select: {
                  id: true,
                  kind: true,
                  label: true,
                  url: true,
                  inlineData: true,
                  version: true,
                  sortOrder: true,
                },
              },
            },
          },
        },
      }),
      prisma.project.findMany({
        where: { id: { in: targetProjectIds }, isActive: true },
        select: {
          id: true,
          slug: true,
          name: true,
          overviewJson: true,
        },
      }),
    ]);

    if (sourceTasks.length < sourceTaskIds.length) {
      const accessibleTaskSet = new Set(sourceTasks.map((t) => t.id));
      const existingCount = await prisma.task.count({
        where: { id: { in: sourceTaskIds }, deletedAt: null },
      });
      if (existingCount > accessibleTaskSet.size) {
        return NextResponse.json(
          { error: "Bạn không có quyền truy cập bài viết nguồn đã chọn." },
          { status: 403 }
        );
      }
    }

    if (sourceTasks.length === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết nguồn hợp lệ." },
        { status: 404 }
      );
    }
    if (targetProjects.length === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy dự án đích hợp lệ." },
        { status: 404 }
      );
    }

    const blockedVirtualTarget = targetProjects.find(
      (p) => p.slug === "don-ngoai-team" || isNoProjectSlug(p.slug) || p.slug === NO_PROJECT_SLUG
    );
    if (blockedVirtualTarget) {
      return NextResponse.json(
        {
          error:
            "Không thể chuyển tiếp bài viết sang danh mục ảo (Đơn Ngoài Team / Không thuộc dự án).",
        },
        { status: 400 }
      );
    }

    const sourceById = new Map(sourceTasks.map((t) => [t.id, t]));
    const orderedSources = sourceTaskIds
      .map((id) => sourceById.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));

    const createdTasks: Array<Record<string, unknown>> = [];
    const createdByProjectId: Record<string, number> = {};
    const enabledGroupChannelProjectIds: string[] = [];
    let skippedDuplicates = 0;

    for (const targetProject of targetProjects) {
      // 1) Tự động bật nền tảng GROUP_SEEDING ở dự án đích nếu chưa bật
      const currentChannels = getProjectEnabledChannels(targetProject.overviewJson);
      if (!currentChannels.includes("GROUP_SEEDING")) {
        const existingOverview =
          targetProject.overviewJson &&
          typeof targetProject.overviewJson === "object" &&
          !Array.isArray(targetProject.overviewJson)
            ? (targetProject.overviewJson as Record<string, unknown>)
            : {};
        await prisma.project.update({
          where: { id: targetProject.id },
          data: {
            overviewJson: {
              ...existingOverview,
              enabledChannels: [...currentChannels, "GROUP_SEEDING"],
            } as Prisma.InputJsonValue,
          },
          select: { id: true },
        });
        enabledGroupChannelProjectIds.push(targetProject.id);
      }

      // 2) Chống chuyển trùng trong cùng dự án đích (Group & Seeding)
      const existingClones = await prisma.task.findMany({
        where: {
          projectId: targetProject.id,
          deletedAt: null,
          sourceTaskId: { in: orderedSources.map((s) => s.id) },
        },
        select: { sourceTaskId: true, platform: true },
      });
      const existingSet = new Set(
        existingClones
          .filter(
            (c) =>
              c.sourceTaskId &&
              (c.platform.toLowerCase().includes("group") ||
                c.platform.toLowerCase().includes("seeding"))
          )
          .map((c) => c.sourceTaskId as string)
      );

      // 3) Chuẩn bị bộ đếm mã code + sortOrder
      const [countInProject, minSortAgg] = await Promise.all([
        prisma.task.count({ where: { projectId: targetProject.id } }),
        prisma.task.aggregate({
          where: { projectId: targetProject.id, deletedAt: null },
          _min: { sortOrder: true },
        }),
      ]);
      const prefix = getProjectCodePrefix(targetProject.slug);
      let nextSeq = countInProject + 1;
      let nextSortOrder = (minSortAgg._min.sortOrder ?? 0) - 1;

      for (const src of orderedSources) {
        if (existingSet.has(src.id)) {
          skippedDuplicates += 1;
          continue;
        }
        // Không nhân bản nếu bài gốc đã nằm sẵn trong Group & Seeding của chính dự án đích
        if (
          src.projectId === targetProject.id &&
          (src.platform.toLowerCase().includes("group") ||
            src.platform.toLowerCase().includes("seeding"))
        ) {
          skippedDuplicates += 1;
          continue;
        }

        const isSourceApproved =
          src.status === "APPROVED_FINAL" ||
          src.status === "PUBLISHED" ||
          src.status === "DONE";
        const nextStatus: TaskStatus =
          preserveApprovedStatus && isSourceApproved
            ? "APPROVED_FINAL"
            : src.status === "DRAFT"
              ? "DRAFT"
              : "IN_PROGRESS";

        // Gom 100% ảnh/ấn phẩm/video từ bài gốc + Media Order con (chống trùng URL/inlineData)
        const clonedAssets: Array<{
          id?: string;
          kind: AssetKind;
          label: string;
          url: string;
          inlineData?: string;
          version: number;
          sortOrder: number;
          createdById: string;
        }> = [];
        const videoAssetsToClone: Array<{
          sourceVideoId: string;
          kind: AssetKind;
          label: string;
          version: number;
          sortOrder: number;
        }> = [];
        let nextClonedSortOrder = 0;
        const seenAssetSig = new Set<string>();
        const pushClonedAsset = (
          a: {
            kind: AssetKind;
            label: string;
            url: string;
            inlineData: string | null;
            version: number;
          },
          fallbackLabel?: string
        ) => {
          const rawInline =
            a.inlineData || (isDataImageUri(a.url) ? a.url : null);
          const cleanUrl = a.url.trim();
          const sig = rawInline
            ? `inline:${rawInline.slice(0, 64)}:${rawInline.length}`
            : `url:${cleanUrl}`;
          if (!cleanUrl && !rawInline) return;
          if (seenAssetSig.has(sig)) return;
          seenAssetSig.add(sig);

          if (rawInline) {
            const newId = generateInlineMediaId("ast");
            clonedAssets.push({
              id: newId,
              kind: a.kind,
              label: a.label || fallbackLabel || "Ảnh bài viết",
              url: buildAssetImagePath(newId),
              inlineData: rawInline,
              version: a.version || 1,
              sortOrder: nextClonedSortOrder++,
              createdById: user.id,
            });
            return;
          }

          const uploadedVideoId = extractUploadedVideoAssetId(cleanUrl);
          if (uploadedVideoId) {
            videoAssetsToClone.push({
              sourceVideoId: uploadedVideoId,
              kind: a.kind,
              label: a.label || fallbackLabel || "Video bài viết",
              version: a.version || 1,
              sortOrder: nextClonedSortOrder++,
            });
            return;
          }

          clonedAssets.push({
            kind: a.kind,
            label: a.label || fallbackLabel || "Link ấn phẩm",
            url: cleanUrl,
            version: a.version || 1,
            sortOrder: nextClonedSortOrder++,
            createdById: user.id,
          });
        };

        for (const a of src.assets) {
          pushClonedAsset(a);
        }
        for (const child of src.childTasks) {
          for (const a of child.assets) {
            pushClonedAsset(a, child.title);
          }
        }

        const code = `${prefix}-GRP-${String(nextSeq++).padStart(2, "0")}-${Math.floor(
          10 + Math.random() * 89
        )}`;

        const created = await prisma.task.create({
          data: {
            code,
            title: src.title,
            description: src.description,
            caption: src.caption,
            platform: PROJECT_CHANNEL_META.GROUP_SEEDING.defaultPlatform,
            publishChannel: null,
            taskType:
              src.taskType === "SEEDING_SUPPORT"
                ? "SEEDING_SUPPORT"
                : "CONTENT_SOCIAL",
            status: nextStatus,
            approvedAt:
              nextStatus === "APPROVED_FINAL"
                ? src.approvedAt ?? new Date()
                : null,
            reviewerId:
              nextStatus === "APPROVED_FINAL" ? src.reviewerId : null,
            priority: src.priority,
            isMediaOrder: false,
            quantity: 1,
            contentPillar: src.contentPillar,
            contentAngle: src.contentAngle,
            postFormat: src.postFormat,
            productLink: src.productLink,
            fbPostLayout: src.fbPostLayout,
            sortOrder: nextSortOrder--,
            projectId: targetProject.id,
            requesterId: user.id,
            assigneeId: user.id,
            sourceTaskId: src.id,
            assignees: {
              create: [{ userId: user.id }],
            },
            assets:
              clonedAssets.length > 0
                ? { create: clonedAssets }
                : undefined,
          },
          include: TASK_CARD_INCLUDE,
        });

        let finalCreated = created;
        if (videoAssetsToClone.length > 0) {
          const clonedVideoSigs = new Set<string>();
          for (const vidItem of videoAssetsToClone) {
            await cloneUploadedVideoAssetForLink({
              sourceVideoId: vidItem.sourceVideoId,
              targetTaskId: created.id,
              kind: vidItem.kind,
              label: vidItem.label,
              version: vidItem.version,
              sortOrder: vidItem.sortOrder,
              createdById: user.id,
              existingVideoSigs: clonedVideoSigs,
            });
          }
          const reloaded = await prisma.task.findUnique({
            where: { id: created.id },
            include: TASK_CARD_INCLUDE,
          });
          if (reloaded) {
            finalCreated = reloaded;
          }
        }

        await recordActivity({
          entityType: "TASK",
          entityId: finalCreated.id,
          taskId: finalCreated.id,
          actorId: user.id,
          action: "CREATE",
          summary: `${user.name} đã chuyển tiếp bài "${src.title}" (${src.project.name} · ${src.code}) sang Group & Seeding của ${targetProject.name}.`,
        });

        createdTasks.push(finalCreated as unknown as Record<string, unknown>);
        createdByProjectId[targetProject.id] =
          (createdByProjectId[targetProject.id] ?? 0) + 1;
        existingSet.add(src.id);
      }
    }

    const sanitized = sanitizeTasksAssets(
      createdTasks as unknown as Array<{
        assets?: Array<{ id: string; url: string }>;
        comments?: Array<{ id: string; attachmentUrl?: string | null }>;
      }>
    );

    return NextResponse.json(
      {
        tasks: sanitized,
        createdCount: sanitized.length,
        skippedDuplicates,
        createdByProjectId,
        enabledGroupChannelProjectIds,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Forward to group error:", err);
    return NextResponse.json(
      { error: "Không thể chuyển tiếp bài viết lúc này." },
      { status: 500 }
    );
  }
}
