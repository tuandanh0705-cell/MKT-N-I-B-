import { notFound, redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isMediaProductionUser, isNoProjectSlug } from "@/lib/constants";
import {
  buildProjectVisibilityWhere,
  buildTaskVisibilityWhere,
  canAccessProject,
  canManageProject,
} from "@/lib/permissions";
import { getAnonymizedTeamCapacity } from "@/lib/capacity";
import { getGeminiConfigStatus } from "@/lib/gemini-ai";
import { loadProjectGroupSeedingBundle } from "@/lib/group-seeding-server";
import { buildProjectChannelSuggestions } from "@/lib/platform-meta";
import { getProjectEnabledChannels } from "@/lib/tiktok-plan";
import {
  SIMPLE_PROJECT_SELECT,
  TASK_CARD_INCLUDE,
  sanitizeTasksAssets,
} from "@/lib/task-queries";
import { ProjectWorkspace } from "@/components/project-workspace";

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    tab?: string;
    taskId?: string;
    openChat?: string;
    parentTaskId?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [{ slug }, { tab, taskId, openChat, parentTaskId }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (isMediaProductionUser(user.role, user.departmentScope) || isNoProjectSlug(slug)) {
    if (taskId) {
      redirect(
        `/my-work?taskId=${encodeURIComponent(taskId)}${
          openChat === "1" ? "&openChat=1" : ""
        }`
      );
    }
    redirect("/my-work");
  }
  const project = await prisma.project.findUnique({
    where: { slug },
    include: {
      members: {
        include: {
          user: { select: { id: true, name: true, title: true } },
        },
      },
    },
  });

  if (!project) notFound();

  const allowed = await canAccessProject(user, project.id);
  if (!allowed) {
    return (
      <div className="max-w-lg mx-auto mt-12 bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">
          Bạn không có quyền truy cập dự án này
        </h1>
        <p className="text-sm text-slate-500">
          Theo phân quyền bảo mật nội bộ, bạn chỉ xem được tiến độ của các dự án mình tham gia hoặc các đầu việc được giao.
        </p>
      </div>
    );
  }

  const enabledChannels = getProjectEnabledChannels(project.overviewJson);
  const shouldEagerLoadGroupSeeding =
    enabledChannels.includes("GROUP_SEEDING") &&
    (tab === "GROUP_DIRECTORY" ||
      tab === "GROUP_DISPATCH" ||
      enabledChannels[0] === "GROUP_SEEDING");

  const [
    rawTasks,
    archivedCount,
    allAccessibleProjects,
    users,
    capacity,
    fanpages,
    resources,
    aiConfig,
    initialGroupSeedingBundle,
  ] =
    await Promise.all([
      prisma.task.findMany({
        where: {
          AND: [
            buildTaskVisibilityWhere(user, project.id),
            taskId
              ? { OR: [{ archivedAt: null }, { id: taskId }] }
              : { archivedAt: null },
          ],
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        include: TASK_CARD_INCLUDE,
      }),
      prisma.task.count({
        where: {
          AND: [
            buildTaskVisibilityWhere(user, project.id),
            { archivedAt: { not: null } },
          ],
        },
      }),
      prisma.project.findMany({
        where: buildProjectVisibilityWhere(user),
        orderBy: { createdAt: "asc" },
        select: SIMPLE_PROJECT_SELECT,
      }),
      prisma.user.findMany({
        where: { isActive: true },
        orderBy: [{ role: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          departmentScope: true,
          title: true,
          avatarColor: true,
          pirateCharacter: true,
          isActive: true,
        },
      }),
      getAnonymizedTeamCapacity(),
      prisma.fanpageChannel.findMany({
        where: {
          isActive: true,
          OR: [{ projectId: project.id }, { projectId: null }],
        },
        select: { name: true, pageUrl: true },
        orderBy: [{ projectId: "desc" }, { createdAt: "asc" }],
      }),
      prisma.workspaceResource.findMany({
        where: {
          OR: [{ projectId: project.id }, { scope: "GLOBAL" }],
        },
        select: { title: true, url: true, linksJson: true, tags: true },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      getGeminiConfigStatus(),
      shouldEagerLoadGroupSeeding
        ? loadProjectGroupSeedingBundle(project.id)
        : Promise.resolve(null),
    ]);

  const tasks = sanitizeTasksAssets(rawTasks);
  const baseChannelSuggestions = buildProjectChannelSuggestions({
    fanpages,
    resources,
  });

  const isProjectManager = await canManageProject(user, project.id);
  const membersLabel = project.members
    .filter((m) => m.scope === "PROJECT_WIDE")
    .map((m) => m.user.name);

  return (
    <ProjectWorkspace
      project={project}
      membersLabel={membersLabel}
      canManageProject={isProjectManager}
      initialTasks={tasks}
      initialArchivedCount={archivedCount}
      allAccessibleProjects={allAccessibleProjects}
      users={users}
      capacity={capacity}
      baseChannelSuggestions={baseChannelSuggestions}
      currentUserId={user.id}
      currentUserRole={user.role}
      currentUserLeadProjectIds={user.leadProjectIds}
      initialAiConfig={aiConfig}
      initialGroupSeedingBundle={initialGroupSeedingBundle}
      initialTab={tab}
      initialTaskId={taskId}
      initialOpenChat={openChat === "1"}
      initialParentTaskId={parentTaskId}
    />
  );
}
