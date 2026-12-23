import { prisma } from "@/lib/prisma";
import { rewriteInlineAssetUrl } from "@/lib/task-queries";
import type {
  CommunityGroupHealthValue,
  CommunityGroupItem,
  CommunityGroupRuleValue,
  CommunityGroupTypeValue,
  GroupCommentLogItem,
  GroupDispatchDeliverable,
  GroupDispatchItem,
  GroupDispatchStatusValue,
  GroupSeedingBundle,
} from "@/lib/group-seeding";

const PIC_SELECT = {
  id: true,
  name: true,
  avatarColor: true,
  pirateCharacter: true,
} as const;

const COMMENT_TEMPLATES_KEY_PREFIX = "group_seeding_comment_scripts:";

export function parseCommentTemplatesMap(
  rawJson: string | null | undefined
): Record<string, string[]> {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, string[]> = {};
    for (const [k, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!k.trim() || !Array.isArray(val)) continue;
      const cleaned = val
        .map((x) => String(x ?? "").trim())
        .filter(Boolean)
        .slice(0, 15);
      if (cleaned.length > 0) {
        out[k.trim()] = cleaned;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveProjectGroupCommentTemplates(
  projectId: string,
  columnKey: string,
  templates: string[]
): Promise<Record<string, string[]>> {
  const key = `${COMMENT_TEMPLATES_KEY_PREFIX}${projectId}`;
  const existingRow = await prisma.appSetting.findUnique({ where: { key } });
  const map = parseCommentTemplatesMap(existingRow?.value);
  const cleanedKey = columnKey.trim().slice(0, 220);
  const cleanedList = Array.from(
    new Set(
      templates
        .map((t) => String(t ?? "").trim().slice(0, 500))
        .filter(Boolean)
    )
  ).slice(0, 15);

  if (cleanedList.length === 0) {
    delete map[cleanedKey];
  } else {
    map[cleanedKey] = cleanedList;
  }

  await prisma.appSetting.upsert({
    where: { key },
    update: { value: JSON.stringify(map) },
    create: { key, value: JSON.stringify(map) },
  });

  return map;
}

export async function loadProjectGroupSeedingBundle(
  projectId: string
): Promise<GroupSeedingBundle> {
  const [allGroups, projectLinks, rawDispatches, rawCommentLogs, templateSetting] =
    await Promise.all([
      prisma.communityGroup.findMany({
        orderBy: [{ groupType: "asc" }, { createdAt: "desc" }],
        include: {
          pic: { select: PIC_SELECT },
          _count: {
            select: { projectLinks: true },
          },
        },
      }),
      prisma.projectCommunityGroup.findMany({
        where: { projectId },
        select: { groupId: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.groupPostDispatch.findMany({
        where: { projectId },
        orderBy: [{ createdAt: "desc" }],
        include: {
          group: {
            select: {
              id: true,
              name: true,
              url: true,
              groupType: true,
              category: true,
              postingRule: true,
              healthStatus: true,
              ruleNote: true,
              memberCount: true,
            },
          },
          pic: { select: PIC_SELECT },
          task: {
            select: {
              id: true,
              code: true,
              title: true,
              caption: true,
              status: true,
              postFormat: true,
              contentAngle: true,
              assets: {
                orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
                select: {
                  id: true,
                  kind: true,
                  label: true,
                  url: true,
                },
              },
              childTasks: {
                where: { deletedAt: null },
                select: {
                  id: true,
                  title: true,
                  assets: {
                    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
                    select: {
                      id: true,
                      kind: true,
                      label: true,
                      url: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.groupSeedingCommentLog.findMany({
        where: { projectId },
        orderBy: [{ loggedDate: "desc" }, { createdAt: "desc" }],
        include: {
          group: {
            select: {
              id: true,
              name: true,
              url: true,
              groupType: true,
              category: true,
            },
          },
          pic: { select: PIC_SELECT },
          task: {
            select: {
              id: true,
              code: true,
              title: true,
            },
          },
        },
      }),
      prisma.appSetting.findUnique({
        where: { key: `${COMMENT_TEMPLATES_KEY_PREFIX}${projectId}` },
      }),
    ]);

  const linkedSet = new Set(projectLinks.map((l) => l.groupId));

  // Thống kê lượt đăng & số comment trong phạm vi dự án này cho từng group
  const statsMap = new Map<
    string,
    {
      totalDispatches: number;
      pendingDispatches: number;
      waitingDispatches: number;
      publishedDispatches: number;
      rejectedDispatches: number;
      totalComments: number;
    }
  >();

  const ensureStats = (gid: string) => {
    let cur = statsMap.get(gid);
    if (!cur) {
      cur = {
        totalDispatches: 0,
        pendingDispatches: 0,
        waitingDispatches: 0,
        publishedDispatches: 0,
        rejectedDispatches: 0,
        totalComments: 0,
      };
      statsMap.set(gid, cur);
    }
    return cur;
  };

  const latestActivityByGroup = new Map<string, Date>();
  for (const d of rawDispatches) {
    const s = ensureStats(d.groupId);
    s.totalDispatches += 1;
    if (d.status === "PENDING") s.pendingDispatches += 1;
    else if (d.status === "WAITING_APPROVAL") s.waitingDispatches += 1;
    else if (d.status === "PUBLISHED") s.publishedDispatches += 1;
    else if (d.status === "REJECTED") s.rejectedDispatches += 1;

    if (d.status === "PUBLISHED" || d.status === "WAITING_APPROVAL") {
      const candidate = d.publishedAt ?? d.updatedAt;
      const curLatest = latestActivityByGroup.get(d.groupId);
      if (!curLatest || candidate.getTime() > curLatest.getTime()) {
        latestActivityByGroup.set(d.groupId, candidate);
      }
    }
  }

  for (const c of rawCommentLogs) {
    const s = ensureStats(c.groupId);
    s.totalComments += c.commentCount;
  }

  const projectGroups: CommunityGroupItem[] = [];
  const sharedGroups: CommunityGroupItem[] = [];

  for (const g of allGroups) {
    const latestFromDispatch = latestActivityByGroup.get(g.id) ?? null;
    const effectiveLastPosted =
      g.lastPostedAt && latestFromDispatch
        ? g.lastPostedAt.getTime() >= latestFromDispatch.getTime()
          ? g.lastPostedAt
          : latestFromDispatch
        : g.lastPostedAt ?? latestFromDispatch;

    const item: CommunityGroupItem = {
      id: g.id,
      name: g.name,
      url: g.url,
      groupType: g.groupType as CommunityGroupTypeValue,
      category: g.category,
      memberCount: g.memberCount,
      postingRule: g.postingRule as CommunityGroupRuleValue,
      healthStatus: g.healthStatus as CommunityGroupHealthValue,
      targetCadence: g.targetCadence,
      ruleNote: g.ruleNote,
      zaloGroupId: g.zaloGroupId,
      picId: g.picId,
      pic: g.pic,
      lastPostedAt: effectiveLastPosted
        ? effectiveLastPosted.toISOString()
        : null,
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
      projectCount: g._count.projectLinks,
      stats: ensureStats(g.id),
    };
    if (linkedSet.has(g.id)) {
      projectGroups.push(item);
    } else {
      sharedGroups.push(item);
    }
  }

  const dispatches: GroupDispatchItem[] = rawDispatches.map((d) => {
    let taskSummary: GroupDispatchItem["task"] = null;
    if (d.task) {
      const seenUrls = new Set<string>();
      const deliverables: GroupDispatchDeliverable[] = [];
      for (const a of d.task.assets) {
        const safeUrl = rewriteInlineAssetUrl(a.id, a.url);
        if (!safeUrl || seenUrls.has(safeUrl)) continue;
        seenUrls.add(safeUrl);
        deliverables.push({
          id: a.id,
          kind: a.kind,
          label: a.label,
          url: safeUrl,
          source: "POST_ASSET",
        });
      }
      for (const child of d.task.childTasks) {
        for (const a of child.assets) {
          const safeUrl = rewriteInlineAssetUrl(a.id, a.url);
          if (!safeUrl || seenUrls.has(safeUrl)) continue;
          seenUrls.add(safeUrl);
          deliverables.push({
            id: a.id,
            kind: a.kind,
            label: a.label || child.title,
            url: safeUrl,
            source: "MEDIA_ORDER",
          });
        }
      }
      taskSummary = {
        id: d.task.id,
        code: d.task.code,
        title: d.task.title,
        caption: d.task.caption,
        status: d.task.status,
        postFormat: d.task.postFormat,
        contentAngle: d.task.contentAngle,
        deliverables,
      };
    }

    return {
      id: d.id,
      projectId: d.projectId,
      groupId: d.groupId,
      taskId: d.taskId,
      customTitle: d.customTitle,
      customContent: d.customContent,
      status: d.status as GroupDispatchStatusValue,
      publishedUrl: d.publishedUrl,
      proofImageUrl: d.proofImageUrl,
      accountUsed: d.accountUsed,
      scheduledAt: d.scheduledAt ? d.scheduledAt.toISOString() : null,
      publishedAt: d.publishedAt ? d.publishedAt.toISOString() : null,
      picId: d.picId,
      note: d.note,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      group: {
        id: d.group.id,
        name: d.group.name,
        url: d.group.url,
        groupType: d.group.groupType as CommunityGroupTypeValue,
        category: d.group.category,
        postingRule: d.group.postingRule as CommunityGroupRuleValue,
        healthStatus: d.group.healthStatus as CommunityGroupHealthValue,
        ruleNote: d.group.ruleNote,
        memberCount: d.group.memberCount,
      },
      pic: d.pic,
      task: taskSummary,
    };
  });

  const commentLogs: GroupCommentLogItem[] = rawCommentLogs.map((c) => ({
    id: c.id,
    projectId: c.projectId,
    groupId: c.groupId,
    taskId: c.taskId,
    commentCount: c.commentCount,
    targetPostUrl: c.targetPostUrl,
    accountUsed: c.accountUsed,
    note: c.note,
    loggedDate: c.loggedDate,
    picId: c.picId,
    createdAt: c.createdAt.toISOString(),
    group: {
      id: c.group.id,
      name: c.group.name,
      url: c.group.url,
      groupType: c.group.groupType as CommunityGroupTypeValue,
      category: c.group.category,
    },
    pic: c.pic,
    task: c.task,
  }));

  const commentTemplatesByColumn = parseCommentTemplatesMap(
    templateSetting?.value
  );

  return {
    projectGroups,
    sharedGroups,
    dispatches,
    commentLogs,
    commentTemplatesByColumn,
  };
}
