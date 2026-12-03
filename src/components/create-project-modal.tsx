"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Link2,
  Plus,
  Settings2,
  Users,
  X,
} from "lucide-react";
import { LogPose3DIcon, PirateAvatar } from "@/components/pirate-art";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import { DEPARTMENT_SCOPE_LABEL } from "@/lib/constants";
import {
  ALL_PROJECT_CHANNELS,
  DEFAULT_ENABLED_CHANNELS,
  PROJECT_CHANNEL_META,
  type ProjectChannelKey,
} from "@/lib/tiktok-plan";
import type { DepartmentScope } from "@/generated/prisma/client";

export interface ProjectPickerMember {
  id: string;
  name: string;
  role: string;
  departmentScope: DepartmentScope | string;
  title?: string | null;
  avatarColor: string;
  pirateCharacter?: string | null;
  isActive?: boolean;
}

export interface CreatedProjectResult {
  id: string;
  slug: string;
  name: string;
  color: string;
  channelSummary?: string | null;
  kpiNote?: string | null;
  overviewJson?: unknown;
  weeklySocialTarget?: number;
  weeklyAdsTarget?: number;
  weeklyImageTarget?: number;
  weeklyVideoTarget?: number;
  memberIds: string[];
}

const PROJECT_COLOR_PRESETS = [
  { hex: "#2563eb", label: "Xanh Đại Dương" },
  { hex: "#ec4899", label: "Hồng San Hô" },
  { hex: "#7c3aed", label: "Tím Hoàng Hôn" },
  { hex: "#10b981", label: "Xanh Đảo Ngọc" },
  { hex: "#f59e0b", label: "Vàng Mũ Rơm" },
  { hex: "#ef4444", label: "Đỏ Hải Tặc" },
  { hex: "#06b6d4", label: "Xanh Biển Sáng" },
  { hex: "#ea580c", label: "Cam Mặt Trời" },
];

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  /** Truyền sẵn danh sách nhân sự nếu đã có (VD từ trang /team); nếu bỏ trống modal sẽ tự tải /api/users */
  initialMembers?: ProjectPickerMember[];
  onCreated?: (project: CreatedProjectResult) => void;
}

export function CreateProjectModal({
  open,
  onClose,
  initialMembers,
  onCreated,
}: CreateProjectModalProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [name, setName] = useState("");
  const [color, setColor] = useState(PROJECT_COLOR_PRESETS[0].hex);
  const [enabledChannels, setEnabledChannels] = useState<ProjectChannelKey[]>(
    DEFAULT_ENABLED_CHANNELS
  );
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  // Mục mở rộng tùy chọn (thu gọn mặc định để form cực thoáng & dễ hiểu)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [weeklySocialTarget, setWeeklySocialTarget] = useState(0);
  const [weeklyAdsTarget, setWeeklyAdsTarget] = useState(0);
  const [weeklyImageTarget, setWeeklyImageTarget] = useState(0);
  const [weeklyVideoTarget, setWeeklyVideoTarget] = useState(0);
  const [kpiNote, setKpiNote] = useState("");
  const [masterResourceUrl, setMasterResourceUrl] = useState("");
  const [description, setDescription] = useState("");

  const [loadedMembers, setLoadedMembers] = useState<ProjectPickerMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<
    "STAY" | "OPEN" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const effectiveMembers = (
    initialMembers && initialMembers.length > 0 ? initialMembers : loadedMembers
  ).filter((m) => m.isActive !== false && m.role !== "LEADER");

  useEffect(() => {
    if (!open) return;
    if (initialMembers && initialMembers.length > 0) return;
    let active = true;
    const load = async () => {
      setLoadingMembers(true);
      try {
        const res = await fetch("/api/users");
        const data = res.ok ? await res.json() : null;
        if (active && Array.isArray(data?.users)) {
          setLoadedMembers(data.users as ProjectPickerMember[]);
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời
      } finally {
        if (active) setLoadingMembers(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, initialMembers]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submittingMode) onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, submittingMode, onClose]);

  if (!open || typeof document === "undefined") return null;

  function toggleChannel(ch: ProjectChannelKey) {
    setEnabledChannels((prev) => {
      if (prev.includes(ch)) {
        if (prev.length === 1) {
          showToast("Dự án cần bật tối thiểu 1 nền tảng triển khai.", "info");
          return prev;
        }
        return prev.filter((item) => item !== ch);
      }
      return [...prev, ch];
    });
  }

  function toggleMember(uid: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  function resetForm() {
    setName("");
    setColor(PROJECT_COLOR_PRESETS[0].hex);
    setEnabledChannels(DEFAULT_ENABLED_CHANNELS);
    setSelectedMemberIds([]);
    setShowAdvanced(false);
    setWeeklySocialTarget(0);
    setWeeklyAdsTarget(0);
    setWeeklyImageTarget(0);
    setWeeklyVideoTarget(0);
    setKpiNote("");
    setMasterResourceUrl("");
    setDescription("");
    setError(null);
  }

  async function submitProject(mode: "STAY" | "OPEN") {
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Vui lòng nhập tên dự án.");
      return;
    }
    setError(null);
    setSubmittingMode(mode);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          color,
          enabledChannels,
          memberIds: selectedMemberIds,
          weeklySocialTarget,
          weeklyAdsTarget,
          weeklyImageTarget,
          weeklyVideoTarget,
          kpiNote: kpiNote.trim() || null,
          masterResourceUrl: masterResourceUrl.trim() || null,
          description: description.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tạo dự án mới.");
        return;
      }

      const created: CreatedProjectResult = {
        ...data.project,
        memberIds: selectedMemberIds,
      };
      onCreated?.(created);
      showToast(
        selectedMemberIds.length > 0
          ? `Đã mở Hải đồ "${created.name}" & gán ${selectedMemberIds.length} thành viên!`
          : `Đã mở Hải đồ "${created.name}"!`
      );
      resetForm();
      onClose();
      router.refresh();
      if (mode === "OPEN") {
        router.push(`/projects/${created.slug}`);
      }
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmittingMode(null);
    }
  }

  const allSelected =
    effectiveMembers.length > 0 &&
    selectedMemberIds.length === effectiveMembers.length;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tạo Dự án mới"
      data-testid="create-project-modal"
      className="fixed inset-0 z-[90] flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={submittingMode ? undefined : onClose}
      />

      <div className="relative z-10 w-full max-w-2xl max-h-[92dvh] clay-modal rounded-[28px] flex flex-col overflow-hidden">
        {/* Header Sunny Clay */}
        <div className="px-5 py-4 clay-modal-header flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/90 border border-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(37,99,235,0.22)]">
              <LogPose3DIcon className="w-9 h-9" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-black text-slate-900 truncate">
                Mở Hải Đồ / Dự Án Mới
              </h2>
              <p className="text-xs text-slate-600 font-medium">
                Chỉ cần 3 bước: đặt tên, chọn nền tảng chạy &amp; chọn thành viên phụ trách.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(submittingMode)}
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-full bg-white/85 hover:bg-white text-slate-500 hover:text-slate-900 shadow-sm cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitProject("STAY");
          }}
          className="flex-1 overflow-y-auto p-5 space-y-5"
        >
          {error && (
            <div className="clay-kpi-peach rounded-2xl px-3.5 py-2.5 text-xs font-bold text-rose-700">
              {error}
            </div>
          )}

          {/* BƯỚC 1: Tên dự án & Màu nhận diện */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                1
              </span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Tên dự án &amp; Màu hòn đảo
              </span>
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                required
                autoFocus
                data-testid="create-project-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Affiliate TikTok Shop, Brand Mỹ Phẩm ABC..."
                className="w-full rounded-2xl border border-blue-200/80 bg-[#FAFBFD] focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 px-4 py-2.5 text-sm font-semibold text-slate-900"
              />

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 mr-1">
                  Màu nhận diện:
                </span>
                {PROJECT_COLOR_PRESETS.map((preset) => {
                  const active =
                    color.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      title={preset.label}
                      onClick={() => setColor(preset.hex)}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                        active
                          ? "ring-2 ring-offset-2 ring-blue-500 scale-110 shadow-sm"
                          : "hover:scale-105 opacity-85 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {active && (
                        <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                      )}
                    </button>
                  );
                })}
                <label
                  title="Chọn màu tùy chỉnh khác"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <span>Khác</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-4 h-4 rounded-full border-0 p-0 cursor-pointer bg-transparent"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* BƯỚC 2: Nền tảng triển khai (đồng bộ trực tiếp với thanh Nền tảng trong Dự án) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Nền tảng triển khai ({enabledChannels.length} kênh)
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-medium">
                Bật đúng tab khi vào Dự án
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_PROJECT_CHANNELS.map((ch) => {
                const meta = PROJECT_CHANNEL_META[ch];
                const checked = enabledChannels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    data-testid={`create-project-channel-${ch}`}
                    onClick={() => toggleChannel(ch)}
                    className={`rounded-2xl border px-3 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                      checked
                        ? "border-blue-400 bg-blue-50/90 text-blue-950 shadow-sm"
                        : "border-slate-200/90 bg-white hover:bg-slate-50 text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <PlatformLogo platform={meta.defaultPlatform} size="xs" />
                      <span className="text-xs font-extrabold truncate">
                        {meta.label}
                      </span>
                    </span>
                    <span
                      className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                        checked
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BƯỚC 3: Chọn thành viên tham gia ngay khi tạo */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-blue-600" />
                  Thành viên phụ trách ({selectedMemberIds.length})
                </span>
              </div>
              {effectiveMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedMemberIds(
                      allSelected ? [] : effectiveMembers.map((m) => m.id)
                    )
                  }
                  className="text-[11px] font-extrabold text-blue-600 hover:underline cursor-pointer"
                >
                  {allSelected ? "Bỏ chọn hết" : "Chọn cả team"}
                </button>
              )}
            </div>

            {loadingMembers ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 px-3 py-4 text-center text-xs text-slate-400">
                Đang tải danh sách thành viên...
              </div>
            ) : effectiveMembers.length === 0 ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 px-3 py-3 text-xs text-slate-500">
                Leader luôn có quyền xem toàn bộ dự án. Bạn có thể gán thêm nhân sự bất cứ lúc nào.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {effectiveMembers.map((m) => {
                  const checked = selectedMemberIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`create-project-member-${m.id}`}
                      onClick={() => toggleMember(m.id)}
                      className={`rounded-2xl border px-2.5 py-1.5 inline-flex items-center gap-2 transition cursor-pointer ${
                        checked
                          ? "border-blue-400 bg-blue-50 text-blue-950 shadow-sm"
                          : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      }`}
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
                      <div className="text-left leading-tight">
                        <div className="text-xs font-extrabold">{m.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {m.title ||
                            DEPARTMENT_SCOPE_LABEL[
                              m.departmentScope as DepartmentScope
                            ] ||
                            "Thành viên"}
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          checked
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* TẦNG 2 (TÙY CHỌN): KPI Tuần, Ghi chú & Link thư mục tổng */}
          <div className="rounded-[22px] border border-blue-100/90 bg-[#F7FAFF] overflow-hidden">
            <button
              type="button"
              data-testid="create-project-advanced-toggle"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-blue-50/70 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-extrabold text-blue-950">
                <Settings2 className="w-4 h-4 text-blue-600" />
                Cài đặt KPI tuần, Mô tả &amp; Link thư mục tổng (tùy chọn)
              </span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4 text-blue-600" />
              ) : (
                <ChevronDown className="w-4 h-4 text-blue-600" />
              )}
            </button>

            {showAdvanced && (
              <div className="px-4 pb-4 pt-1 border-t border-blue-100/80 space-y-3.5 text-xs">
                <div>
                  <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                    Chỉ tiêu sản lượng mỗi tuần (bỏ trống hoặc để 0 nếu chưa cố định):
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                        Bài Social / tuần
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={weeklySocialTarget}
                        onChange={(e) =>
                          setWeeklySocialTarget(Math.max(0, Number(e.target.value)))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                        Mẫu Ads / tuần
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={weeklyAdsTarget}
                        onChange={(e) =>
                          setWeeklyAdsTarget(Math.max(0, Number(e.target.value)))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                        Ảnh thiết kế / tuần
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={weeklyImageTarget}
                        onChange={(e) =>
                          setWeeklyImageTarget(Math.max(0, Number(e.target.value)))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                        Video / tuần
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={weeklyVideoTarget}
                        onChange={(e) =>
                          setWeeklyVideoTarget(Math.max(0, Number(e.target.value)))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Ghi chú mục tiêu / KPI ngắn
                    </label>
                    <input
                      type="text"
                      value={kpiNote}
                      onChange={(e) => setKpiNote(e.target.value)}
                      placeholder="VD: 10 bài + 50 leads/tuần"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Link thư mục tổng (Drive / Sheet / Notion)
                    </label>
                    <div className="relative">
                      <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={masterResourceUrl}
                        onChange={(e) => setMasterResourceUrl(e.target.value)}
                        placeholder="https://drive.google.com/..."
                        className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mô tả ngắn về dự án
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="VD: Triển khai kênh TikTok bán đồ gia dụng & Fanpage kéo inbox..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Footer 2 lựa chọn rõ ràng */}
        <div className="px-5 py-3.5 bg-[#F7FAFF] border-t border-blue-100/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={Boolean(submittingMode)}
            onClick={onClose}
            className="clay-pill rounded-2xl hover:bg-slate-50 px-4 py-2 text-xs font-extrabold text-slate-600 cursor-pointer transition"
          >
            Hủy
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="create-project-submit-btn"
              disabled={Boolean(submittingMode)}
              onClick={() => void submitProject("STAY")}
              className="clay-pill rounded-2xl hover:bg-blue-50 text-blue-800 px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {submittingMode === "STAY" ? "Đang tạo..." : "Tạo dự án"}
            </button>
            <button
              type="button"
              data-testid="create-project-submit-open-btn"
              disabled={Boolean(submittingMode)}
              onClick={() => void submitProject("OPEN")}
              className="clay-btn-ocean rounded-2xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <span>
                {submittingMode === "OPEN" ? "Đang mở..." : "Tạo & Mở ngay"}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
