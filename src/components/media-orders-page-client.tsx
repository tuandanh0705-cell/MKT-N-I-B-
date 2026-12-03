"use client";

import { useState } from "react";
import { Camera } from "lucide-react";
import {
  MediaBriefBoard,
  type MediaBriefKind,
  type MediaBriefTabKind,
} from "@/components/media-brief-board";
import { CreateTaskModal } from "@/components/create-task-modal";
import { TaskDrawer } from "@/components/task-drawer";
import { SunnyShipIllustration } from "@/components/pirate-art";
import type { VideoOrderKind } from "@/lib/media-brief";
import type {
  CapacityItem,
  SimpleProject,
  SimpleUser,
  TaskItem,
} from "@/types/crm";
import type { UserRole } from "@/generated/prisma/client";

interface MediaOrdersPageClientProps {
  initialTasks: TaskItem[];
  projects: SimpleProject[];
  users: SimpleUser[];
  capacity: CapacityItem[];
  currentUserId: string;
  currentUserRole: UserRole;
  initialTab?: MediaBriefTabKind;
  initialTaskId?: string;
  initialOpenChat?: boolean;
}

export function MediaOrdersPageClient({
  initialTasks,
  projects,
  users,
  capacity,
  currentUserId,
  currentUserRole,
  initialTab,
  initialTaskId,
  initialOpenChat = false,
}: MediaOrdersPageClientProps) {
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    initialTaskId || null
  );
  const [drawerInitialTab, setDrawerInitialTab] = useState<"OVERVIEW" | "CHAT">(
    initialOpenChat ? "CHAT" : "OVERVIEW"
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [createBriefKind, setCreateBriefKind] =
    useState<MediaBriefKind>("MEDIA_IMAGE");
  const [createVideoKind, setCreateVideoKind] =
    useState<VideoOrderKind>("SHOOT_AND_EDIT");
  const [createOutsideDept, setCreateOutsideDept] = useState(false);

  function handleTaskUpdated(updated: TaskItem) {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }

  function handleTaskDeleted(deletedId: string) {
    setTasks((prev) => prev.filter((t) => t.id !== deletedId));
  }

  return (
    <div className="space-y-5">
      <div className="clay-hero rounded-[28px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white clay-squircle flex items-center justify-center shrink-0">
            <Camera className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-black text-slate-900">
              Order Media &amp; Brief Ảnh / Video
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Chọn danh mục: <strong>Brief Ảnh</strong>,{" "}
              <strong>Brief Video</strong> hoặc <strong>Đơn Ngoài Team</strong> để theo dõi Ngày order, Tình trạng, Deadline và Số lượng.
            </p>
          </div>
        </div>
        <SunnyShipIllustration className="w-16 h-16 shrink-0 hidden sm:block animate-float-slow" />
      </div>

      <MediaBriefBoard
        tasks={tasks}
        projects={projects}
        defaultProjectId={projects[0]?.id}
        initialTab={initialTab}
        users={users}
        capacity={capacity}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        showProjectColumn
        onSelectTask={(taskId) => {
          setDrawerInitialTab("OVERVIEW");
          setActiveTaskId(taskId);
        }}
        onTaskCreated={(createdTask) =>
          setTasks((prev) => [createdTask, ...prev])
        }
        onTaskUpdated={handleTaskUpdated}
        onTaskDeleted={handleTaskDeleted}
        onOpenCreateModal={(kind, videoKind, outsideDepartment) => {
          setCreateBriefKind(kind);
          if (videoKind) setCreateVideoKind(videoKind);
          setCreateOutsideDept(Boolean(outsideDepartment));
          setCreateOpen(true);
        }}
      />

      <CreateTaskModal
        key={`global-media-${createBriefKind}-${createVideoKind}-${createOutsideDept ? "ext" : "int"}-${createOpen ? "open" : "closed"}`}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        projects={projects}
        users={users}
        initialCapacity={capacity}
        currentUserId={currentUserId}
        defaultProjectId={projects[0]?.id}
        defaultTaskType={createBriefKind}
        defaultOrderMode="MEDIA"
        defaultVideoKind={createVideoKind}
        defaultOutsideDepartment={createOutsideDept}
        onCreated={(newTask) => setTasks((prev) => [newTask, ...prev])}
      />

      <TaskDrawer
        taskId={activeTaskId}
        currentUserRole={currentUserRole}
        centeredModal
        initialTab={drawerInitialTab}
        onClose={() => {
          setActiveTaskId(null);
          setDrawerInitialTab("OVERVIEW");
        }}
        onUpdated={handleTaskUpdated}
        onDeleted={handleTaskDeleted}
        onDuplicated={(dup) => setTasks((prev) => [dup, ...prev])}
      />
    </div>
  );
}
