"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserPlus,
  Mail,
  BellRing,
  CheckCircle2,
  AlertCircle,
  Shield,
  FolderPlus,
  Pencil,
  Plus,
  ArrowRight,
  Users,
} from "lucide-react";
import { DEPARTMENT_SCOPE_LABEL } from "@/lib/constants";
import { ACCESS_TIER_META, getUserAccessTier } from "@/lib/access-tier";
import {
  resolveEffectiveDailyKpi,
  summarizeDailyKpiText,
  type DailyKpiItem,
} from "@/lib/daily-kpi";
import { formatVnDateTime } from "@/lib/dates";
import {
  getProjectEnabledChannels,
  PROJECT_CHANNEL_META,
} from "@/lib/tiktok-plan";
import {
  LogPose3DIcon,
  PirateAvatar,
  getPirateCharacter,
} from "@/components/pirate-art";
import { PlatformLogo } from "@/components/platform-logo";
import {
  CreateProjectModal,
  type CreatedProjectResult,
} from "@/components/create-project-modal";
import {
  TeamEditUserModal,
  type TeamEditUserTarget,
} from "@/components/team-edit-user-modal";
import { GoogleFormIntakeSetupCard } from "@/components/team-intake-card";
import { PirateCharacterPicker } from "@/components/team-pirate-picker";
import { useToast } from "@/components/toast-provider";
import type {
  DepartmentScope,
  EmploymentType,
  UserRole,
} from "@/generated/prisma/client";

interface TeamUserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentScope: DepartmentScope;
  employmentType: EmploymentType;
  title: string;
  avatarColor: string;
  pirateCharacter?: string | null;
  birthDate?: string | null;
  weeklyImageLimit: number | null;
  dailyVideoLimit: number | null;
  dailyKpiJson?: unknown;
  isActive: boolean;
  projectMemberships: {
    id: string;
    scope: string;
    project: { id: string; name: string; slug: string };
  }[];
}

interface ProjectOption {
  id: string;
  name: string;
  slug: string;
  channelSummary?: string | null;
  kpiNote?: string | null;
  color: string;
  overviewJson?: unknown;
  weeklySocialTarget?: number;
  weeklyAdsTarget?: number;
  weeklyImageTarget?: number;
  weeklyVideoTarget?: number;
}

interface CronLogRow {
  id: string;
  slot: string;
  runDate: string;
  emailsSent: number;
  notificationsCreated: number;
  summary: string | null;
  createdAt: string | Date;
}

interface TeamAdminViewProps {
  initialUsers: TeamUserRow[];
  initialProjects: ProjectOption[];
  smtpConfigured: boolean;
  smtpUserPreview: string | null;
  initialCronLogs: CronLogRow[];
}

export function TeamAdminView({
  initialUsers,
  initialProjects,
  smtpConfigured,
  smtpUserPreview,
  initialCronLogs,
}: TeamAdminViewProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [users, setUsers] = useState<TeamUserRow[]>(initialUsers);
  const [projects, setProjects] = useState<ProjectOption[]>(initialProjects);
  const [cronLogs, setCronLogs] = useState<CronLogRow[]>(initialCronLogs);

  // Active tab on /team (3 gọn gàng: Nhân sự & 3 cấp | Dự án / Hải đồ | Tự động hóa & Cổng đơn)
  const [activeTab, setActiveTab] = useState<"MEMBERS" | "PROJECTS" | "AUTOMATION">(
    "MEMBERS"
  );
  const [showCreateUserForm, setShowCreateUserForm] = useState(false);

  // Create User form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("123456");
  const [role, setRole] = useState<UserRole>("MEMBER");
  const [scope, setScope] = useState<DepartmentScope>("CONTENT");
  const [employmentType, setEmploymentType] = useState<EmploymentType>("FULL_TIME");
  const [pirateCharacter, setPirateCharacter] = useState<string>("");
  const [birthDate, setBirthDate] = useState<string>("");
  const [creating, setCreating] = useState(false);

  // Edit User modal state
  const [editingUser, setEditingUser] = useState<TeamUserRow | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  // Create Project modal state
  const [createProjectOpen, setCreateProjectOpen] = useState(false);

  const [assignProjectByUser, setAssignProjectByUser] = useState<
    Record<string, string>
  >({});

  const [runningSlot, setRunningSlot] = useState<string | null>(null);

  async function handleSaveUser(payload: {
    id: string;
    name: string;
    title: string;
    role: UserRole;
    departmentScope: DepartmentScope;
    employmentType: EmploymentType;
    pirateCharacter: string | null;
    birthDate: string | null;
    weeklyImageLimit: number | null;
    dailyVideoLimit: number | null;
    dailyKpiJson?: DailyKpiItem[];
    newPassword?: string;
  }) {
    setSavingUser(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật được nhân sự.", "error");
        return;
      }
      setUsers((prev) =>
        prev.map((row) =>
          row.id === payload.id ? { ...row, ...data.user } : row
        )
      );
      setEditingUser(null);
      showToast(`Đã cập nhật tài khoản ${data.user.name}.`);
      router.refresh();
    } finally {
      setSavingUser(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          role,
          departmentScope: scope,
          employmentType,
          pirateCharacter: pirateCharacter || null,
          birthDate: birthDate || null,
          title: DEPARTMENT_SCOPE_LABEL[scope],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể tạo tài khoản.", "error");
      } else {
        setUsers((prev) => [
          ...prev,
          {
            ...data.user,
            avatarColor: data.user.avatarColor || "#2563eb",
            pirateCharacter: data.user.pirateCharacter ?? null,
            birthDate: data.user.birthDate ?? null,
            weeklyImageLimit: null,
            dailyVideoLimit: null,
            projectMemberships: [],
          },
        ]);
        setName("");
        setEmail("");
        setPirateCharacter("");
        setBirthDate("");
        setShowCreateUserForm(false);
        showToast(`Đã tạo tài khoản ${data.user.email}.`);
        router.refresh();
      }
    } finally {
      setCreating(false);
    }
  }

  function handleProjectCreated(created: CreatedProjectResult) {
    setProjects((prev) => [
      ...prev,
      {
        id: created.id,
        name: created.name,
        slug: created.slug,
        channelSummary: created.channelSummary ?? null,
        kpiNote: created.kpiNote ?? null,
        color: created.color,
        overviewJson: created.overviewJson,
        weeklySocialTarget: created.weeklySocialTarget ?? 0,
        weeklyAdsTarget: created.weeklyAdsTarget ?? 0,
        weeklyImageTarget: created.weeklyImageTarget ?? 0,
        weeklyVideoTarget: created.weeklyVideoTarget ?? 0,
      },
    ]);
    if (created.memberIds.length > 0) {
      const assignedSet = new Set(created.memberIds);
      setUsers((prev) =>
        prev.map((u) => {
          if (!assignedSet.has(u.id)) return u;
          if (u.projectMemberships.some((m) => m.project.id === created.id)) {
            return u;
          }
          return {
            ...u,
            projectMemberships: [
              ...u.projectMemberships,
              {
                id: `${u.id}-${created.id}`,
                scope: "PROJECT_WIDE",
                project: {
                  id: created.id,
                  name: created.name,
                  slug: created.slug,
                },
              },
            ],
          };
        })
      );
    }
  }

  async function toggleUserActive(u: TeamUserRow) {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, isActive: !u.isActive }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((row) =>
          row.id === u.id ? { ...row, isActive: !u.isActive } : row
        )
      );
      showToast(
        !u.isActive
          ? `Đã mở khóa tài khoản ${u.name}.`
          : `Đã tạm khóa tài khoản ${u.name}.`,
        "info"
      );
      router.refresh();
    }
  }

  async function assignProject(userId: string) {
    const projectId = assignProjectByUser[userId] || projects[0]?.id;
    if (!projectId) return;
    const res = await fetch(`/api/projects/${projectId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId,
        scope: "PROJECT_WIDE",
        roleLabel: "Phụ trách dự án",
      }),
    });
    if (res.ok) {
      const proj = projects.find((p) => p.id === projectId);
      if (proj) {
        setUsers((prev) =>
          prev.map((u) => {
            if (u.id !== userId) return u;
            const already = u.projectMemberships.some(
              (m) => m.project.id === projectId
            );
            if (already) return u;
            return {
              ...u,
              projectMemberships: [
                ...u.projectMemberships,
                {
                  id: `${userId}-${projectId}`,
                  scope: "PROJECT_WIDE",
                  project: proj,
                },
              ],
            };
          })
        );
        showToast(`Đã giao quyền Phụ trách dự án (Cấp 2) cho dự án ${proj.name}.`);
        router.refresh();
      }
    }
  }

  async function removeProject(userId: string, projectId: string) {
    const res = await fetch(
      `/api/projects/${projectId}/members?userId=${userId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                projectMemberships: u.projectMemberships.filter(
                  (m) => m.project.id !== projectId
                ),
              }
            : u
        )
      );
      showToast("Đã gỡ quyền dự án.", "info");
      router.refresh();
    }
  }

  async function triggerReminder(slot: string) {
    setRunningSlot(slot);
    try {
      const res = await fetch(`/api/cron/reminders?slot=${slot}&force=1`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok) {
        showToast(
          `Đã chạy ${slot}: ${data.notificationsCreated} thông báo, ${data.emailsSent} email.`
        );
        setCronLogs((prev) => [
          {
            id: `${slot}-${Date.now()}`,
            slot,
            runDate: data.runDate,
            emailsSent: data.emailsSent,
            notificationsCreated: data.notificationsCreated,
            summary: data.summary,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 9),
        ]);
        router.refresh();
      } else {
        showToast(data.error || "Chạy nhắc lịch thất bại.", "error");
      }
    } finally {
      setRunningSlot(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">
            🐌 Quản trị Băng &amp; Ốc Sên Tin
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Phân quyền 3 cấp bậc, quản lý Hải đồ dự án &amp; cài đặt nhắc lịch Email / Cổng nhận đơn.
          </p>
        </div>

        <div
          data-testid="team-admin-tabs"
          className="inline-flex flex-wrap rounded-2xl bg-[#EEF4FC] p-1 gap-1 self-start sm:self-auto"
        >
          <button
            type="button"
            data-testid="team-tab-members"
            onClick={() => setActiveTab("MEMBERS")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "MEMBERS"
                ? "clay-nav-active"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Nhân sự &amp; 3 cấp ({users.length})
          </button>
          <button
            type="button"
            data-testid="team-tab-projects"
            onClick={() => setActiveTab("PROJECTS")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "PROJECTS"
                ? "clay-nav-active"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Dự án / Hải đồ ({projects.length})
          </button>
          <button
            type="button"
            data-testid="team-tab-automation"
            onClick={() => setActiveTab("AUTOMATION")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "AUTOMATION"
                ? "clay-nav-active"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Tự động hóa &amp; Cổng đơn
          </button>
        </div>
      </div>

      {/* TAB 3: Tự động hóa Gmail SMTP, Cron & Cổng nhận đơn */}
      {activeTab === "AUTOMATION" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 clay-card rounded-[24px] p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Ốc Sên Truyền Tin Gmail Team MKT &amp; Nhắc lịch tự động
                    </h2>
                    <p className="text-xs text-slate-500">
                      Lịch chuẩn: 09:00 Check-in • 15:00 Nộp duyệt • 16:00 Leader duyệt • 17:30 Bàn giao • T6 12:00 Plan
                    </p>
                  </div>
                </div>

                {smtpConfigured ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2.5 py-1 text-xs font-semibold shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    SMTP Sẵn sàng ({smtpUserPreview})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-1 text-xs font-semibold shrink-0">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Chưa cài SMTP (Đang log thử)
                  </span>
                )}
              </div>

              {!smtpConfigured && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 leading-relaxed">
                  Để gửi Email thật bằng <strong>1 Gmail của Team MKT</strong>: vào Google Account → Security → 2-Step Verification → <strong>App passwords</strong> tạo mật khẩu 16 ký tự, sau đó điền{" "}
                  <code className="bg-slate-200/70 px-1 rounded">SMTP_USER</code> và{" "}
                  <code className="bg-slate-200/70 px-1 rounded">SMTP_PASS</code> vào file <code className="bg-slate-200/70 px-1 rounded">.env</code> (hoặc Settings của Vercel).
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-blue-600" />
                  Chạy thử bộ nhắc lịch ngay:
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { slot: "MORNING_CHECKIN", label: "09:00 Check-in" },
                    { slot: "AFTERNOON_SUBMIT", label: "15:00 Nộp duyệt" },
                    { slot: "LEADER_REVIEW", label: "16:00 Leader duyệt" },
                    { slot: "EVENING_HANDOVER", label: "17:30 Bàn giao" },
                    { slot: "WEEKLY_PLAN", label: "T6 12:00 Plan tuần" },
                  ].map((item) => (
                    <button
                      key={item.slot}
                      type="button"
                      disabled={runningSlot !== null}
                      onClick={() => triggerReminder(item.slot)}
                      className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition cursor-pointer"
                    >
                      {runningSlot === item.slot ? "Đang chạy..." : item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 clay-card rounded-[24px] p-4 sm:p-5">
              <h2 className="text-sm font-bold text-slate-900 mb-3">
                Nhật ký Nhắc lịch tự động
              </h2>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {cronLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    Chưa có lượt chạy nhắc lịch nào.
                  </p>
                ) : (
                  cronLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-800">
                        <span>{log.slot}</span>
                        <span className="text-[11px] text-slate-400">
                          {formatVnDateTime(log.createdAt)}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        {log.summary} ({log.notificationsCreated} thông báo, {log.emailsSent} email)
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Cổng Nhận Việc Ngoài Team qua Google Form (D-7 Rule) */}
          <GoogleFormIntakeSetupCard onSimulatedCreated={() => router.refresh()} />
        </div>
      )}

      {/* TAB 2: Quản lý Hải Đồ / Dự án đang chạy + Mở Popup Tạo Dự án mới */}
      {activeTab === "PROJECTS" && (
        <div
          id="create-project"
          className="scroll-mt-20 clay-card rounded-[26px] p-4 sm:p-5 space-y-4"
        >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl clay-kpi-sky flex items-center justify-center shrink-0">
              <LogPose3DIcon className="w-9 h-9" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-black text-slate-900">
                Quản lý Dự án / Hải Đồ ({projects.length} dự án đang chạy)
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Tạo dự án mới theo đúng nền tảng triển khai, gán nhân sự 1 chạm &amp; mở nhanh vào từng Hải đồ.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="team-open-create-project-btn"
            onClick={() => setCreateProjectOpen(true)}
            className="clay-btn-ocean rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tạo Dự án mới
          </button>
        </div>

        {/* Danh sách các dự án đang chạy — nhìn rõ nền tảng, nhân sự & mở thẳng */}
        {projects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-blue-200 bg-[#F7FAFF] p-6 text-center text-xs text-slate-500">
            Chưa có dự án nào. Bấm <strong>+ Tạo Dự án mới</strong> để mở Hải đồ đầu tiên!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {projects.map((p) => {
              const channels = getProjectEnabledChannels(p.overviewJson);
              const assignedMembers = users.filter(
                (u) =>
                  u.role !== "LEADER" &&
                  u.isActive &&
                  u.projectMemberships.some(
                    (m) => m.project.id === p.id && m.scope === "PROJECT_WIDE"
                  )
              );
              return (
                <div
                  key={p.id}
                  className="rounded-[22px] border border-blue-100/90 bg-[#FAFCFF] hover:bg-white hover:border-blue-300 hover:shadow-sm p-3.5 flex flex-col justify-between gap-3 transition"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 ring-4 ring-white shadow-sm"
                          style={{ backgroundColor: p.color }}
                        />
                        <h3 className="font-display text-sm font-black text-slate-900 truncate">
                          {p.name}
                        </h3>
                      </div>
                      <Link
                        href={`/projects/${p.slug}`}
                        className="rounded-full bg-white border border-blue-100 hover:border-blue-400 hover:text-blue-700 text-slate-600 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 transition"
                      >
                        Mở
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>

                    {/* Nền tảng đang bật */}
                    <div className="flex flex-wrap items-center gap-1">
                      {channels.map((ch) => {
                        const meta = PROJECT_CHANNEL_META[ch];
                        return (
                          <span
                            key={ch}
                            className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200/90 px-2 py-0.5 text-[10.5px] font-bold text-slate-700"
                          >
                            <PlatformLogo
                              platform={meta.defaultPlatform}
                              size="xs"
                            />
                            {meta.shortLabel}
                          </span>
                        );
                      })}
                    </div>

                    {p.kpiNote && (
                      <div className="text-[11px] font-semibold text-blue-700/90 line-clamp-1">
                        🎯 {p.kpiNote}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-blue-100/70 flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-slate-500 font-semibold">
                      <Users className="w-3.5 h-3.5 text-blue-500" />
                      {assignedMembers.length > 0
                        ? `${assignedMembers.length} phụ trách dự án (Cấp 2)`
                        : "Chưa gán phụ trách (Chỉ Leader)"}
                    </span>
                    {assignedMembers.length > 0 && (
                      <div className="flex items-center -space-x-1.5">
                        {assignedMembers.slice(0, 4).map((m) => (
                          <span
                            key={m.id}
                            className="rounded-full ring-2 ring-white inline-flex"
                          >
                            <PirateAvatar
                              name={m.name}
                              color={m.avatarColor}
                              scope={m.departmentScope}
                              pirateCharacter={m.pirateCharacter}
                              size="sm"
                              showBadge={false}
                              animate={false}
                            />
                          </span>
                        ))}
                        {assignedMembers.length > 4 && (
                          <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 text-[10px] font-black flex items-center justify-center ring-2 ring-white">
                            +{assignedMembers.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      <CreateProjectModal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        initialMembers={users}
        onCreated={handleProjectCreated}
      />

      {/* TAB 1 (Mặc định): Nhân sự & Phân quyền 3 cấp bậc */}
      {activeTab === "MEMBERS" && (
        <div className="space-y-4">
          {/* Tổng quan Mô hình 3 Cấp Bậc Phân Quyền */}
          <div
            data-testid="team-3tier-guide"
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            {(
              [
                "TIER_1_LEADER",
                "TIER_2_PROJECT_LEAD",
                "TIER_3_TASK_ASSIGNEE",
              ] as const
            ).map((tierKey) => {
              const meta = ACCESS_TIER_META[tierKey];
              const count = users.filter((u) => {
                if (!u.isActive) return false;
                const leads = u.projectMemberships
                  .filter((m) => m.scope === "PROJECT_WIDE")
                  .map((m) => m.project.id);
                return getUserAccessTier({ role: u.role, leadProjectIds: leads }) === tierKey;
              }).length;
              return (
                <div
                  key={tierKey}
                  className="clay-card rounded-[22px] p-3.5 space-y-1.5 border border-slate-200/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${meta.badgeClass}`}
                    >
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="text-xs font-black text-slate-700">
                      {count} người
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {meta.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Form Tạo tài khoản mới (thu gọn mặc định, mở 1 chạm) */}
          {showCreateUserForm && (
            <div className="clay-card rounded-[24px] p-4 sm:p-5 border-2 border-amber-200/80">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-amber-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    ⚓ Chiêu mộ Nhân sự mới vào Băng Hải Tặc
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateUserForm(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Đóng
                </button>
              </div>

              <form onSubmit={handleCreateUser} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Họ tên *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ví dụ: Phương Anh"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Email đăng nhập *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ten@metaecom.vn"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Mật khẩu
                  </label>
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Quyền
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm bg-white"
                  >
                    <option value="MEMBER">Cấp 2 / 3 • Thành viên</option>
                    <option value="LEADER">Cấp 1 • Leader / Admin</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Chuyên môn &amp; Hình thức
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={scope}
                      onChange={(e) => setScope(e.target.value as DepartmentScope)}
                      className="w-full rounded-xl border border-slate-200 px-2 py-2 text-xs bg-white"
                    >
                      {Object.entries(DEPARTMENT_SCOPE_LABEL).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={employmentType}
                      onChange={(e) =>
                        setEmploymentType(e.target.value as EmploymentType)
                      }
                      className="rounded-xl border border-slate-200 px-2 py-2 text-xs bg-white"
                    >
                      <option value="FULL_TIME">Full</option>
                      <option value="PART_TIME">Part</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-gradient-to-r from-red-500 to-amber-500 hover:from-red-600 hover:to-amber-600 text-white px-4 py-2 text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
                >
                  {creating ? "Đang tạo..." : "+ Chiêu mộ"}
                </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      🎂 Ngày sinh nhật (tùy chọn — để chúc mừng đúng ngày)
                    </label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-amber-100">
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Chọn nhân vật One Piece 3D cho nhân sự mới (15 nhân vật: Jinbe, Brook, Ace, Sabo, Law, Shanks...)
                  </label>
                  <PirateCharacterPicker
                    value={pirateCharacter}
                    onChange={setPirateCharacter}
                    users={users}
                  />
                </div>
              </form>
            </div>
          )}

          {/* Bảng Danh sách Nhân sự & Gán Dự án */}
          <div className="clay-card rounded-[24px] overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-amber-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-700" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  ⚓ Danh sách Băng Hải Tặc &amp; Phân Quyền 3 Cấp Bậc ({users.length})
                </h2>
              </div>
              <button
                type="button"
                data-testid="team-toggle-create-user-btn"
                onClick={() => setShowCreateUserForm((v) => !v)}
                className="clay-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {showCreateUserForm ? "Ẩn form tạo mới" : "+ Chiêu mộ nhân sự"}
              </button>
            </div>

        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-amber-200 bg-amber-50/70 text-amber-900/80 text-xs uppercase">
              <th className="py-3 px-4">Nhân sự</th>
              <th className="py-3 px-4">Cấp bậc / Chuyên môn</th>
              <th className="py-3 px-4">Công suất chuẩn</th>
              <th className="py-3 px-4">Dự án phụ trách (Cấp 2)</th>
              <th className="py-3 px-4">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-100/80">
            {users.map((u) => {
              const pirate = getPirateCharacter(
                u.name,
                u.departmentScope,
                u.pirateCharacter
              );
              const leadMemberships = u.projectMemberships.filter(
                (m) => m.scope === "PROJECT_WIDE"
              );
              const userTier = getUserAccessTier({
                role: u.role,
                leadProjectIds: leadMemberships.map((m) => m.project.id),
              });
              const tierMeta = ACCESS_TIER_META[userTier];
              return (
              <tr key={u.id} className="hover:bg-amber-50/40">
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2.5">
                    <PirateAvatar
                      name={u.name}
                      color={u.avatarColor}
                      scope={u.departmentScope}
                      pirateCharacter={u.pirateCharacter}
                      size="md"
                    />
                    <div>
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <button
                        type="button"
                        onClick={() => setEditingUser(u)}
                        title="Bấm để đổi nhân vật"
                        className="text-[11px] font-semibold text-amber-700 hover:text-sky-600 hover:underline cursor-pointer text-left"
                      >
                        {pirate.emoji} {pirate.characterName}
                      </button>
                      <div className="text-[11px] text-slate-400">
                        {u.email}
                        {u.birthDate ? ` • 🎂 ${u.birthDate.slice(8, 10)}/${u.birthDate.slice(5, 7)}` : ""}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${tierMeta.badgeClass}`}
                      >
                        {tierMeta.emoji} {tierMeta.badgeLabel}
                      </span>
                      <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10px] font-semibold">
                        {DEPARTMENT_SCOPE_LABEL[u.departmentScope] || u.departmentScope}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {u.employmentType === "FULL_TIME" ? "Full-time" : "Part-time"}
                      {u.title ? ` • ${u.title}` : ""}
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4 text-xs font-medium text-slate-700">
                  <div className="space-y-0.5">
                    <div>
                      {summarizeDailyKpiText(resolveEffectiveDailyKpi(u).items)}
                    </div>
                    {(u.weeklyImageLimit || u.dailyVideoLimit) && (
                      <div className="text-[11px] text-slate-400">
                        Giới hạn:{" "}
                        {[
                          u.weeklyImageLimit ? `${u.weeklyImageLimit} ảnh/tuần` : null,
                          u.dailyVideoLimit ? `${u.dailyVideoLimit} video/ngày` : null,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </div>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4">
                  {u.role === "LEADER" ? (
                    <span className="text-xs font-semibold text-amber-800">
                      👑 Toàn bộ hệ thống &amp; duyệt Final cuối
                    </span>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        {leadMemberships.length === 0 ? (
                          <span className="text-xs text-slate-400 italic">
                            Cấp 3 • Chỉ làm task được giao &amp; Order
                          </span>
                        ) : (
                          leadMemberships.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-800"
                            >
                              🧭 {m.project.name}
                              <button
                                type="button"
                                onClick={() => removeProject(u.id, m.project.id)}
                                className="text-blue-400 hover:text-rose-600 ml-0.5 cursor-pointer"
                                title="Gỡ quyền Phụ trách dự án này"
                              >
                                ×
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <select
                          value={assignProjectByUser[u.id] || projects[0]?.id || ""}
                          onChange={(e) =>
                            setAssignProjectByUser((prev) => ({
                              ...prev,
                              [u.id]: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                        >
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => assignProject(u.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-blue-700 text-white px-2 py-1 text-[11px] font-semibold cursor-pointer transition"
                        >
                          <FolderPlus className="w-3 h-3" />
                          Giao phụ trách
                        </button>
                      </div>
                    </div>
                  )}
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingUser(u)}
                      className="rounded-lg border border-slate-200 hover:bg-slate-100 p-1.5 text-slate-600 cursor-pointer"
                      title="Sửa thông tin & đặt lại mật khẩu"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleUserActive(u)}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        u.isActive
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {u.isActive ? "Hoạt động" : "Tạm khóa"}
                    </button>
                  </div>
                </td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>
        </div>
      )}

      <TeamEditUserModal
        user={editingUser as TeamEditUserTarget | null}
        allUsers={users}
        projects={projects}
        saving={savingUser}
        onClose={() => setEditingUser(null)}
        onSave={handleSaveUser}
      />
    </div>
  );
}
