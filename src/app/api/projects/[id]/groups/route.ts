import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canAccessProject, canManageProject } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeExternalUrl } from "@/lib/group-seeding";
import { loadProjectGroupSeedingBundle } from "@/lib/group-seeding-server";
import type {
  CommunityGroupHealth,
  CommunityGroupRule,
  CommunityGroupType,
} from "@/generated/prisma/client";

const VALID_TYPES = new Set<CommunityGroupType>([
  "FB_ADMIN",
  "FB_SEEDING",
  "ZALO",
]);
const VALID_HEALTHS = new Set<CommunityGroupHealth>([
  "HEALTHY",
  "WATCH",
  "RESTRICTED",
  "PAUSED",
]);
const VALID_RULES = new Set<CommunityGroupRule>([
  "OPEN",
  "APPROVAL_REQUIRED",
  "COMMENT_ONLY",
  "ADMIN_ONLY",
]);

function parseType(val: unknown): CommunityGroupType {
  const s = String(val ?? "").toUpperCase() as CommunityGroupType;
  return VALID_TYPES.has(s) ? s : "FB_SEEDING";
}

function parseHealth(val: unknown): CommunityGroupHealth {
  const s = String(val ?? "").toUpperCase() as CommunityGroupHealth;
  return VALID_HEALTHS.has(s) ? s : "HEALTHY";
}

function parseRule(val: unknown): CommunityGroupRule {
  const s = String(val ?? "").toUpperCase() as CommunityGroupRule;
  return VALID_RULES.has(s) ? s : "OPEN";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập dự án này." },
      { status: 403 }
    );
  }

  const bundle = await loadProjectGroupSeedingBundle(projectId);
  return NextResponse.json(bundle);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền quản lý kho Group của dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    // 1. Gắn các group đã có từ Kho chung vào dự án này
    if (body.mode === "ATTACH" && Array.isArray(body.groupIds)) {
      const groupIds = Array.from(
        new Set(
          body.groupIds
            .map((x: unknown) => String(x ?? "").trim())
            .filter(Boolean)
        )
      ) as string[];
      if (groupIds.length === 0) {
        return NextResponse.json(
          { error: "Chưa chọn group nào để gắn vào dự án." },
          { status: 400 }
        );
      }

      await prisma.projectCommunityGroup.createMany({
        data: groupIds.map((groupId) => ({ projectId, groupId })),
        skipDuplicates: true,
      });

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json({
        attachedCount: groupIds.length,
        bundle,
      });
    }

    // 2. Nhập hàng loạt (từ dán Excel/Sheet hoặc nhóm mẫu)
    if (body.mode === "BULK_CREATE" && Array.isArray(body.groups)) {
      const rawItems = body.groups as Array<Record<string, unknown>>;
      const defaultPicId =
        typeof body.defaultPicId === "string" && body.defaultPicId.trim()
          ? body.defaultPicId.trim()
          : null;

      if (rawItems.length === 0) {
        return NextResponse.json(
          { error: "Danh sách group nhập vào đang trống." },
          { status: 400 }
        );
      }

      const existingGroups = await prisma.communityGroup.findMany({
        select: { id: true, name: true, url: true, groupType: true },
      });

      const byUrl = new Map<string, string>();
      const byNameType = new Map<string, string>();
      for (const eg of existingGroups) {
        if (eg.url) byUrl.set(eg.url.trim().toLowerCase(), eg.id);
        byNameType.set(`${eg.groupType}:${eg.name.trim().toLowerCase()}`, eg.id);
      }

      let linkedExistingCount = 0;
      const toLinkIds: string[] = [];
      const toCreateData: Array<{
        name: string;
        url: string | null;
        groupType: CommunityGroupType;
        category: string | null;
        memberCount: number;
        postingRule: CommunityGroupRule;
        healthStatus: CommunityGroupHealth;
        targetCadence: string | null;
        ruleNote: string | null;
        zaloGroupId: string | null;
        picId: string | null;
      }> = [];
      const pendingKeys = new Set<string>();

      for (const row of rawItems.slice(0, 300)) {
        const name = String(row.name ?? "").trim().slice(0, 160);
        if (!name) continue;
        const url = normalizeExternalUrl(
          typeof row.url === "string" ? row.url : null
        );
        const groupType = parseType(row.groupType);
        const existingId =
          (url && byUrl.get(url.toLowerCase())) ||
          byNameType.get(`${groupType}:${name.toLowerCase()}`);

        if (existingId) {
          toLinkIds.push(existingId);
          linkedExistingCount += 1;
          continue;
        }

        const dedupeKey = url
          ? `u:${url.toLowerCase()}`
          : `n:${groupType}:${name.toLowerCase()}`;
        if (pendingKeys.has(dedupeKey)) continue;
        pendingKeys.add(dedupeKey);

        toCreateData.push({
          name,
          url,
          groupType,
          category:
            typeof row.category === "string" && row.category.trim()
              ? row.category.trim().slice(0, 60)
              : null,
          memberCount: Math.max(0, Math.floor(Number(row.memberCount) || 0)),
          postingRule: parseRule(row.postingRule),
          healthStatus: parseHealth(row.healthStatus),
          targetCadence:
            typeof row.targetCadence === "string" && row.targetCadence.trim()
              ? row.targetCadence.trim().slice(0, 60)
              : null,
          ruleNote:
            typeof row.ruleNote === "string" && row.ruleNote.trim()
              ? row.ruleNote.trim().slice(0, 400)
              : null,
          zaloGroupId:
            typeof row.zaloGroupId === "string" && row.zaloGroupId.trim()
              ? row.zaloGroupId.trim().slice(0, 120)
              : null,
          picId:
            typeof row.picId === "string" && row.picId.trim()
              ? row.picId.trim()
              : defaultPicId,
        });
      }

      let createdCount = 0;
      if (toCreateData.length > 0) {
        const createdRows = await prisma.communityGroup.createManyAndReturn({
          data: toCreateData,
          select: { id: true },
        });
        createdCount = createdRows.length;
        for (const r of createdRows) {
          toLinkIds.push(r.id);
        }
      }

      if (toLinkIds.length > 0) {
        await prisma.projectCommunityGroup.createMany({
          data: Array.from(new Set(toLinkIds)).map((groupId) => ({
            projectId,
            groupId,
          })),
          skipDuplicates: true,
        });
      }

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json(
        { createdCount, linkedExistingCount, bundle },
        { status: 201 }
      );
    }

    // 3. Tạo 1 group mới và gắn vào dự án
    const name = String(body.name ?? "").trim().slice(0, 160);
    if (!name) {
      return NextResponse.json(
        { error: "Tên group không được để trống." },
        { status: 400 }
      );
    }

    const url = normalizeExternalUrl(
      typeof body.url === "string" ? body.url : null
    );
    const groupType = parseType(body.groupType);

    const created = await prisma.communityGroup.create({
      data: {
        name,
        url,
        groupType,
        category:
          typeof body.category === "string" && body.category.trim()
            ? body.category.trim().slice(0, 60)
            : null,
        memberCount: Math.max(0, Math.floor(Number(body.memberCount) || 0)),
        postingRule: parseRule(body.postingRule),
        healthStatus: parseHealth(body.healthStatus),
        targetCadence:
          typeof body.targetCadence === "string" && body.targetCadence.trim()
            ? body.targetCadence.trim().slice(0, 60)
            : null,
        ruleNote:
          typeof body.ruleNote === "string" && body.ruleNote.trim()
            ? body.ruleNote.trim().slice(0, 400)
            : null,
        zaloGroupId:
          typeof body.zaloGroupId === "string" && body.zaloGroupId.trim()
            ? body.zaloGroupId.trim().slice(0, 120)
            : null,
        picId:
          typeof body.picId === "string" && body.picId.trim()
            ? body.picId.trim()
            : null,
        projectLinks: {
          create: { projectId },
        },
      },
      select: { id: true },
    });

    const bundle = await loadProjectGroupSeedingBundle(projectId);
    return NextResponse.json({ groupId: created.id, bundle }, { status: 201 });
  } catch (err) {
    console.error("Create community group error:", err);
    return NextResponse.json(
      { error: "Không thể lưu group mới. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền chỉnh sửa kho Group của dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    // Cập nhật hàng loạt nhiều group
    if (Array.isArray(body.groupIds) && body.groupIds.length > 0) {
      const groupIds = Array.from(
        new Set(
          body.groupIds
            .map((x: unknown) => String(x ?? "").trim())
            .filter(Boolean)
        )
      ) as string[];
      const updateData: Record<string, unknown> = {};
      if (body.healthStatus !== undefined) {
        updateData.healthStatus = parseHealth(body.healthStatus);
      }
      if (body.postingRule !== undefined) {
        updateData.postingRule = parseRule(body.postingRule);
      }
      if (body.groupType !== undefined) {
        updateData.groupType = parseType(body.groupType);
      }
      if (body.picId !== undefined) {
        updateData.picId = body.picId ? String(body.picId).trim() : null;
      }
      if (body.category !== undefined) {
        updateData.category = body.category
          ? String(body.category).trim().slice(0, 60)
          : null;
      }
      if (body.targetCadence !== undefined) {
        updateData.targetCadence = body.targetCadence
          ? String(body.targetCadence).trim().slice(0, 60)
          : null;
      }

      if (Object.keys(updateData).length > 0) {
        await prisma.communityGroup.updateMany({
          where: {
            id: { in: groupIds },
            projectLinks: { some: { projectId } },
          },
          data: updateData,
        });
      }

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json({ updatedCount: groupIds.length, bundle });
    }

    // Cập nhật 1 group
    const groupId = String(body.groupId ?? "").trim();
    if (!groupId) {
      return NextResponse.json({ error: "Thiếu groupId." }, { status: 400 });
    }

    const linkExists = await prisma.projectCommunityGroup.findFirst({
      where: { projectId, groupId },
      select: { groupId: true },
    });
    if (!linkExists) {
      return NextResponse.json(
        { error: "Group này không thuộc dự án hiện tại." },
        { status: 404 }
      );
    }

    const updateData: Record<string, unknown> = {};
    if (body.name !== undefined && String(body.name).trim()) {
      updateData.name = String(body.name).trim().slice(0, 160);
    }
    if (body.url !== undefined) {
      updateData.url = normalizeExternalUrl(
        typeof body.url === "string" ? body.url : null
      );
    }
    if (body.groupType !== undefined) {
      updateData.groupType = parseType(body.groupType);
    }
    if (body.category !== undefined) {
      updateData.category = body.category
        ? String(body.category).trim().slice(0, 60)
        : null;
    }
    if (body.memberCount !== undefined) {
      updateData.memberCount = Math.max(
        0,
        Math.floor(Number(body.memberCount) || 0)
      );
    }
    if (body.postingRule !== undefined) {
      updateData.postingRule = parseRule(body.postingRule);
    }
    if (body.healthStatus !== undefined) {
      updateData.healthStatus = parseHealth(body.healthStatus);
    }
    if (body.targetCadence !== undefined) {
      updateData.targetCadence = body.targetCadence
        ? String(body.targetCadence).trim().slice(0, 60)
        : null;
    }
    if (body.ruleNote !== undefined) {
      updateData.ruleNote = body.ruleNote
        ? String(body.ruleNote).trim().slice(0, 400)
        : null;
    }
    if (body.zaloGroupId !== undefined) {
      updateData.zaloGroupId = body.zaloGroupId
        ? String(body.zaloGroupId).trim().slice(0, 120)
        : null;
    }
    if (body.picId !== undefined) {
      updateData.picId = body.picId ? String(body.picId).trim() : null;
    }

    await prisma.communityGroup.update({
      where: { id: groupId },
      data: updateData,
    });

    const bundle = await loadProjectGroupSeedingBundle(projectId);
    return NextResponse.json({ bundle });
  } catch (err) {
    console.error("Update community group error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin group." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền gỡ Group của dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const groupIds: string[] = Array.isArray(body.groupIds)
      ? Array.from(
          new Set(
            body.groupIds
              .map((x: unknown) => String(x ?? "").trim())
              .filter(Boolean)
          )
        )
      : body.groupId
        ? [String(body.groupId).trim()]
        : [];

    if (groupIds.length === 0) {
      return NextResponse.json({ error: "Thiếu group cần gỡ." }, { status: 400 });
    }

    // Gỡ liên kết khỏi dự án hiện tại (không xóa dữ liệu của các dự án khác đang dùng chung)
    await prisma.projectCommunityGroup.deleteMany({
      where: {
        projectId,
        groupId: { in: groupIds },
      },
    });

    // Nếu group không còn thuộc dự án nào và chưa có lịch sử đăng/cmt, dọn sạch để không rác kho chung
    const orphans = await prisma.communityGroup.findMany({
      where: {
        id: { in: groupIds },
        projectLinks: { none: {} },
        dispatches: { none: {} },
        commentLogs: { none: {} },
      },
      select: { id: true },
    });
    if (orphans.length > 0) {
      await prisma.communityGroup.deleteMany({
        where: { id: { in: orphans.map((o) => o.id) } },
      });
    }

    const bundle = await loadProjectGroupSeedingBundle(projectId);
    return NextResponse.json({ removedCount: groupIds.length, bundle });
  } catch (err) {
    console.error("Remove community group error:", err);
    return NextResponse.json(
      { error: "Không thể gỡ group khỏi dự án." },
      { status: 500 }
    );
  }
}
