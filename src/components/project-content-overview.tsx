"use client";

import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Pencil,
  Save,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { PlatformLogo } from "@/components/platform-logo";
import { isImeComposingKeyEvent } from "@/lib/ime";
import {
  getContentRouteMeta,
  getPostFormatMeta,
  getProjectContentOptions,
  normalizeProjectOverview,
  type ProjectContentOptionKind,
  type ProjectOverviewData,
} from "@/lib/content-plan";
import {
  DEFAULT_ENABLED_CHANNELS,
  PROJECT_CHANNEL_META,
  getTikTokOptions,
  isTaskInChannel,
  normalizeChannelStrategy,
  type ChannelStrategyData,
  type ProjectChannelKey,
} from "@/lib/tiktok-plan";
import { useToast } from "@/components/toast-provider";
import type { SimpleProject, TaskItem } from "@/types/crm";

export function ProjectContentOverviewPanel({
  project,
  tasks,
  activeChannel = "FACEBOOK",
  enabledChannels = DEFAULT_ENABLED_CHANNELS,
  tiktokSeriesCount = 0,
  groupSummary,
  onProjectUpdated,
  onOpenOptionsModal,
}: {
  project: SimpleProject;
  tasks: TaskItem[];
  membersLabel?: string[];
  activeChannel?: ProjectChannelKey;
  enabledChannels?: ProjectChannelKey[];
  tiktokSeriesCount?: number;
  groupSummary?: {
    totalGroups: number;
    fbAdminCount: number;
    fbSeedingCount: number;
    zaloCount: number;
    publishedDispatches: number;
    waitingDispatches: number;
    pendingDispatches: number;
    totalComments: number;
  };
  onProjectUpdated: (updated: Partial<SimpleProject>) => void;
  onJumpTab?: (
    tab:
      | "MATRIX"
      | "CONTENT_CALENDAR"
      | "TIKTOK_SERIES"
      | "TIKTOK_SCRIPTS"
      | "GROUP_DIRECTORY"
      | "GROUP_DISPATCH"
  ) => void;
  onNewPost?: () => void;
  onOpenOptionsModal?: (tab: ProjectContentOptionKind) => void;
}) {
  const { showToast } = useToast();
  const initialOverview = normalizeProjectOverview(
    project.overviewJson,
    project.description
  );
  const projectOptions = getProjectContentOptions(project.overviewJson);
  const tiktokOptions = getTikTokOptions(project.overviewJson);
  const channelMeta = PROJECT_CHANNEL_META[activeChannel];
  const isTikTok = activeChannel === "TIKTOK";
  const isFacebook = activeChannel === "FACEBOOK";
  const isGroupSeeding = activeChannel === "GROUP_SEEDING";

  const [editingCore, setEditingCore] = useState(false);
  const [savingCore, setSavingCore] = useState(false);
  const [form, setForm] = useState<ProjectOverviewData>(initialOverview);

  const [editingChannel, setEditingChannel] = useState(false);
  const [savingChannel, setSavingChannel] = useState(false);
  const [channelForm, setChannelForm] = useState<ChannelStrategyData>(() =>
    normalizeChannelStrategy(project.overviewJson, activeChannel)
  );
  const [prevChannelKey, setPrevChannelKey] = useState<string>(
    `${project.id}:${activeChannel}`
  );

  // Thêm nhanh Ngành / Format cho TikTok ngay trong Tổng quan
  const [newIndustryDraft, setNewIndustryDraft] = useState("");
  const [newFormatDraft, setNewFormatDraft] = useState("");
  const [savingOpt, setSavingOpt] = useState(false);
  const [overviewSection, setOverviewSection] = useState<"CHANNEL" | "CORE">(
    isFacebook ? "CORE" : "CHANNEL"
  );
  const [optionsExpanded, setOptionsExpanded] = useState(false);

  const currentChannelKey = `${project.id}:${activeChannel}`;
  if (prevChannelKey !== currentChannelKey) {
    setPrevChannelKey(currentChannelKey);
    setEditingChannel(false);
    setOverviewSection(activeChannel === "FACEBOOK" ? "CORE" : "CHANNEL");
    setChannelForm(normalizeChannelStrategy(project.overviewJson, activeChannel));
  }

  const savedChannelStrategy = normalizeChannelStrategy(
    project.overviewJson,
    activeChannel
  );

  const contentTasks = tasks.filter(
    (t) =>
      !t.archivedAt &&
      (!t.isMediaOrder || Boolean(t.postFormat || t.contentAngle || t.caption)) &&
      isTaskInChannel(t, activeChannel, enabledChannels)
  );
  const waitingCount = contentTasks.filter(
    (t) => t.status === "WAITING_APPROVAL" || t.status === "REQUESTER_REVIEW"
  ).length;
  const approvedCount = contentTasks.filter((t) =>
    ["APPROVED_FINAL", "PUBLISHED", "DONE"].includes(t.status)
  ).length;
  const airedCount = contentTasks.filter(
    (t) => t.isAired || t.status === "PUBLISHED"
  ).length;
  const draftCount = contentTasks.filter((t) =>
    ["DRAFT", "IN_PROGRESS", "REVISION_NEEDED"].includes(t.status)
  ).length;

  async function handleSaveCore(e: React.FormEvent) {
    e.preventDefault();
    setSavingCore(true);
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          overviewJson: form,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được tổng quan dự án.", "error");
        return;
      }
      onProjectUpdated({ overviewJson: data.project.overviewJson });
      setEditingCore(false);
      showToast("Đã lưu Hồ sơ Tổng Quan Dự Án!");
    } finally {
      setSavingCore(false);
    }
  }

  async function handleSaveChannelStrategy(e: React.FormEvent) {
    e.preventDefault();
    setSavingChannel(true);
    try {
      const existingOverview =
        project.overviewJson &&
        typeof project.overviewJson === "object" &&
        !Array.isArray(project.overviewJson)
          ? (project.overviewJson as Record<string, unknown>)
          : {};
      const existingChannelOverviews =
        existingOverview.channelOverviews &&
        typeof existingOverview.channelOverviews === "object" &&
        !Array.isArray(existingOverview.channelOverviews)
          ? (existingOverview.channelOverviews as Record<string, unknown>)
          : {};

      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          overviewJson: {
            channelOverviews: {
              ...existingChannelOverviews,
              [activeChannel]: channelForm,
            },
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được chiến lược kênh.", "error");
        return;
      }
      onProjectUpdated({ overviewJson: data.project.overviewJson });
      setEditingChannel(false);
      showToast(`Đã lưu Chiến lược kênh ${channelMeta.label}!`);
    } finally {
      setSavingChannel(false);
    }
  }

  async function updateTikTokOptionList(
    field: "tiktokIndustries" | "tiktokFormats",
    nextList: string[]
  ) {
    if (nextList.length === 0) return;
    setSavingOpt(true);
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          overviewJson: {
            [field]: nextList,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật được danh sách tùy chọn.", "error");
        return;
      }
      onProjectUpdated({ overviewJson: data.project.overviewJson });
      showToast("Đã cập nhật tùy chọn TikTok!");
    } finally {
      setSavingOpt(false);
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Thanh tóm tắt chỉ số gọn 1 dòng thay cho 5 ô KPI cồng kềnh */}
      <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span className="text-slate-500">
            {isTikTok ? "Tập TikTok:" : `Bài ${channelMeta.shortLabel}:`}{" "}
            <strong className="text-slate-900 font-black">{contentTasks.length}</strong>
          </span>
          {isTikTok ? (
            <span className="text-slate-500">
              Series:{" "}
              <strong className="text-violet-700 font-black">{tiktokSeriesCount}</strong>
            </span>
          ) : isGroupSeeding && groupSummary ? (
            <>
              <span className="text-slate-500">
                Kho Group:{" "}
                <strong className="text-teal-700 font-black">
                  {groupSummary.totalGroups}
                </strong>
                <span className="text-[11px] text-slate-400 ml-1">
                  ({groupSummary.fbAdminCount} Admin · {groupSummary.fbSeedingCount}{" "}
                  Seeding · {groupSummary.zaloCount} Zalo)
                </span>
              </span>
              <span className="text-slate-500">
                Lượt đã lên / Chờ duyệt:{" "}
                <strong className="text-emerald-700 font-black">
                  {groupSummary.publishedDispatches}
                </strong>{" "}
                /{" "}
                <strong className="text-amber-700 font-black">
                  {groupSummary.waitingDispatches}
                </strong>
              </span>
              <span className="text-slate-500">
                Cmt Seeding:{" "}
                <strong className="text-violet-700 font-black">
                  {groupSummary.totalComments}
                </strong>
              </span>
            </>
          ) : (
            <span className="text-slate-500">
              Đang làm:{" "}
              <strong className="text-sky-700 font-black">{draftCount}</strong>
            </span>
          )}
          {!isGroupSeeding && (
            <>
              <span className="text-slate-500">
                Chờ duyệt:{" "}
                <strong className="text-violet-700 font-black">{waitingCount}</strong>
              </span>
              <span className="text-slate-500">
                Đã duyệt / Air:{" "}
                <strong className="text-emerald-700 font-black">
                  {approvedCount} / {airedCount}
                </strong>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1">
          {isTikTok || isGroupSeeding ? (
            <>
              <span>
                Mục tiêu:{" "}
                <strong>
                  {savedChannelStrategy.weeklyTarget ||
                    (isTikTok
                      ? `${project.weeklyVideoTarget || 0} clip/tuần`
                      : `${project.weeklySocialTarget || 0} lượt phủ group/tuần`)}
                </strong>
              </span>
              {savedChannelStrategy.postingSchedule && (
                <span className="text-amber-700">
                  · {savedChannelStrategy.postingSchedule}
                </span>
              )}
            </>
          ) : (
            <span>
              KPI/tuần: Social <strong>{project.weeklySocialTarget || 0}</strong> · Ads{" "}
              <strong>{project.weeklyAdsTarget || 0}</strong> · Ảnh{" "}
              <strong>{project.weeklyImageTarget || 0}</strong> · Video{" "}
              <strong>{project.weeklyVideoTarget || 0}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Bộ chuyển gọn 2 phần cho TikTok / Kênh khác (không chồng 2 card dài cùng lúc) */}
      {!isFacebook && (
        <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 gap-1 text-xs">
          <button
            type="button"
            onClick={() => setOverviewSection("CHANNEL")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold cursor-pointer transition ${
              overviewSection === "CHANNEL"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <PlatformLogo platform={channelMeta.defaultPlatform} size="xs" />
            Chiến lược {channelMeta.label}
          </button>
          <button
            type="button"
            onClick={() => setOverviewSection("CORE")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold cursor-pointer transition ${
              overviewSection === "CORE"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            Thông tin lõi dự án (dùng chung)
          </button>
        </div>
      )}

      {/* =================================================================
          PHẦN 1 (RIÊNG CHO TIKTOK & NỀN TẢNG KHÁC): CHIẾN LƯỢC KÊNH RIÊNG
         ================================================================= */}
      {!isFacebook && overviewSection === "CHANNEL" && (
        <div
          data-testid={`channel-strategy-card-${activeChannel}`}
          className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${channelMeta.badgeClass}`}
              >
                <PlatformLogo
                  platform={channelMeta.defaultPlatform}
                  size="xs"
                />
                {channelMeta.label}
              </span>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                {isTikTok
                  ? `Hồ sơ kênh TikTok — ${project.name}`
                  : `Chiến lược kênh ${channelMeta.label} — ${project.name}`}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="edit-channel-strategy-btn"
                onClick={() => {
                  setChannelForm(
                    normalizeChannelStrategy(project.overviewJson, activeChannel)
                  );
                  setEditingChannel((v) => !v);
                }}
                className="rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {editingChannel ? (
                  <X className="w-3.5 h-3.5" />
                ) : (
                  <Pencil className="w-3.5 h-3.5" />
                )}
                {editingChannel ? "Đóng" : `Sửa chiến lược ${channelMeta.shortLabel}`}
              </button>
            </div>
          </div>

          {editingChannel ? (
            <form onSubmit={handleSaveChannelStrategy} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isTikTok
                      ? "1. Định vị kênh TikTok & Mục tiêu tăng trưởng"
                      : isGroupSeeding
                        ? "1. Mục tiêu phủ Group & Cộng đồng"
                        : `1. Định vị kênh ${channelMeta.label}`}
                  </label>
                  <textarea
                    rows={3}
                    value={channelForm.channelPositioning}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        channelPositioning: e.target.value,
                      }))
                    }
                    placeholder={
                      isGroupSeeding
                        ? "VD: Nuôi nhóm Admin 28K TV giữ tương tác đều + phủ 40 group Seeding & 15 nhóm Zalo kéo inbox tư vấn..."
                        : "VD: Kênh chia sẻ thực chiến lên sàn cho chủ xưởng & mẹ bỉm, kéo inbox tư vấn và gắn giỏ..."
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isTikTok
                      ? "2. Hình tượng VJ / Host & Phong cách nói"
                      : isGroupSeeding
                        ? "2. Giọng văn Seeding & Vai nhập vai"
                        : "2. Giọng điệu / Người dẫn nội dung"}
                  </label>
                  <textarea
                    rows={3}
                    value={channelForm.vjPersona}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        vjPersona: e.target.value,
                      }))
                    }
                    placeholder={
                      isGroupSeeding
                        ? "VD: Giọng chủ shop / người dùng thật chia sẻ trải nghiệm, không bán hàng lộ liễu; Zalo ngắn gọn vào thẳng lợi ích..."
                        : "VD: VJ nữ 25–30 tuổi, giọng dứt khoát, gần gũi, mặc trang phục gọn gàng theo bối cảnh xưởng/nhà..."
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isTikTok
                      ? "3. Nhịp dựng, Thời lượng & Style Video"
                      : isGroupSeeding
                        ? "3. Quy cách bài đăng FB Group & Zalo"
                        : "3. Format & Quy cách hình ảnh / Video"}
                  </label>
                  <textarea
                    rows={2}
                    value={channelForm.editingStyle}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        editingStyle: e.target.value,
                      }))
                    }
                    placeholder={
                      isGroupSeeding
                        ? "VD: FB ưu tiên ảnh chụp thật / infographic ngắn + chèn link ở comment; Zalo 1 ảnh vuông + 4 dòng ngắn gọn..."
                        : "VD: 45–60s, Hook 3s cắt jump-cut nhanh, sub chữ to giữa khung an toàn, nhạc nền nhẹ..."
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isGroupSeeding
                      ? "4. Luật tránh spam & kiểm duyệt Group"
                      : "4. Lưu ý kiểm chứng / Chính sách nền tảng"}
                  </label>
                  <textarea
                    rows={2}
                    value={channelForm.notes}
                    onChange={(e) =>
                      setChannelForm((p) => ({ ...p, notes: e.target.value }))
                    }
                    placeholder={
                      isGroupSeeding
                        ? "VD: Đổi câu mở bài mỗi 3–5 group FB, cách nhau 5 phút/lượt, không gắn link trực tiếp ở group kiểm duyệt gắt..."
                        : "VD: Không nhắc từ cấm TikTok, che logo đối thủ, ghi rõ nguồn số liệu..."
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    KPI / Tuần riêng
                  </label>
                  <input
                    type="text"
                    value={channelForm.weeklyTarget}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        weeklyTarget: e.target.value,
                      }))
                    }
                    placeholder="VD: 5 clip/tuần"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Khung giờ đăng chuẩn
                  </label>
                  <input
                    type="text"
                    value={channelForm.postingSchedule}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        postingSchedule: e.target.value,
                      }))
                    }
                    placeholder="VD: 11:30 & 19:30 T2-T7"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Hashtag kênh mặc định
                  </label>
                  <input
                    type="text"
                    value={channelForm.hashtagsDefault}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        hashtagsDefault: e.target.value,
                      }))
                    }
                    placeholder="#tiktokshop #metaecom"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Link kênh / Sheet kế hoạch
                  </label>
                  <input
                    type="url"
                    value={channelForm.channelUrl}
                    onChange={(e) =>
                      setChannelForm((p) => ({
                        ...p,
                        channelUrl: e.target.value,
                      }))
                    }
                    placeholder="https://www.tiktok.com/@..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingChannel(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-600 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingChannel}
                  className="rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingChannel
                    ? "Đang lưu..."
                    : `Lưu chiến lược ${channelMeta.shortLabel}`}
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {[
                {
                  title: isTikTok
                    ? "🎬 Định vị kênh TikTok"
                    : isGroupSeeding
                      ? "🎯 Mục tiêu phủ Group"
                      : "🎯 Định vị kênh",
                  value: savedChannelStrategy.channelPositioning,
                  accent: "bg-slate-50 border-slate-200",
                },
                {
                  title: isTikTok
                    ? "🎤 Hình tượng VJ / Host"
                    : isGroupSeeding
                      ? "🗣️ Giọng văn Seeding"
                      : "🗣️ Giọng điệu",
                  value: savedChannelStrategy.vjPersona,
                  accent: "bg-violet-50/60 border-violet-200",
                },
                {
                  title: isTikTok
                    ? "✂️ Nhịp dựng & Thời lượng"
                    : isGroupSeeding
                      ? "📐 Quy cách FB & Zalo"
                      : "📐 Quy cách",
                  value: savedChannelStrategy.editingStyle,
                  accent: "bg-sky-50/60 border-sky-200",
                },
                {
                  title: isGroupSeeding
                    ? "🛡️ Luật tránh spam & kiểm duyệt"
                    : "✅ Lưu ý kiểm chứng / Chính sách",
                  value: savedChannelStrategy.notes,
                  accent: "bg-emerald-50/60 border-emerald-200",
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className={`rounded-xl border p-3.5 space-y-1 ${card.accent}`}
                >
                  <div className="font-extrabold text-slate-900">
                    {card.title}
                  </div>
                  {card.value.trim() ? (
                    <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                      {card.value}
                    </p>
                  ) : (
                    <p className="text-slate-400 italic">
                      Chưa nhập — bấm Sửa để điền định vị kênh
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {!editingChannel &&
            (savedChannelStrategy.hashtagsDefault ||
              savedChannelStrategy.channelUrl) && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                {savedChannelStrategy.hashtagsDefault && (
                  <div>
                    <span className="font-bold text-slate-700 mr-1.5">
                      Hashtag {channelMeta.shortLabel}:
                    </span>
                    <span className="font-mono text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {savedChannelStrategy.hashtagsDefault}
                    </span>
                  </div>
                )}
                {savedChannelStrategy.channelUrl && (
                  <a
                    href={savedChannelStrategy.channelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 px-3 py-1.5 font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Mở kênh {channelMeta.shortLabel}
                  </a>
                )}
              </div>
            )}

          {/* Bộ Option riêng cho TikTok (Ngành hàng & Bối cảnh / Format) — thu gọn mặc định */}
          {isTikTok && (
            <div className="pt-2.5 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setOptionsExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5 text-violet-600" />
                Tùy chỉnh Ngành hàng ({tiktokOptions.industries.length}) &amp; Format ({tiktokOptions.formats.length})
                {optionsExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {optionsExpanded && (
                <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <div className="font-extrabold text-slate-800">
                  🏷️ Danh mục Ngành hàng TikTok ({tiktokOptions.industries.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {tiktokOptions.industries.map((ind) => (
                    <span
                      key={ind}
                      className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-900"
                    >
                      {ind}
                      {tiktokOptions.industries.length > 1 && (
                        <button
                          type="button"
                          disabled={savingOpt}
                          onClick={() =>
                            void updateTikTokOptionList(
                              "tiktokIndustries",
                              tiktokOptions.industries.filter((x) => x !== ind)
                            )
                          }
                          title={`Xóa ngành ${ind}`}
                          className="text-violet-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newIndustryDraft}
                    onChange={(e) => setNewIndustryDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !isImeComposingKeyEvent(e) &&
                        newIndustryDraft.trim()
                      ) {
                        e.preventDefault();
                        const val = newIndustryDraft.trim();
                        if (
                          !tiktokOptions.industries.some(
                            (x) => x.toLowerCase() === val.toLowerCase()
                          )
                        ) {
                          void updateTikTokOptionList("tiktokIndustries", [
                            ...tiktokOptions.industries,
                            val,
                          ]);
                        }
                        setNewIndustryDraft("");
                      }
                    }}
                    placeholder="Thêm ngành mới (vd: Mỹ phẩm, Nội thất)..."
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingOpt || !newIndustryDraft.trim()}
                    onClick={() => {
                      const val = newIndustryDraft.trim();
                      if (!val) return;
                      if (
                        !tiktokOptions.industries.some(
                          (x) => x.toLowerCase() === val.toLowerCase()
                        )
                      ) {
                        void updateTikTokOptionList("tiktokIndustries", [
                          ...tiktokOptions.industries,
                          val,
                        ]);
                      }
                      setNewIndustryDraft("");
                    }}
                    className="rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                  >
                    + Thêm
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <div className="font-extrabold text-slate-800">
                  🎥 Bối cảnh / Format TikTok ({tiktokOptions.formats.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {tiktokOptions.formats.map((fmt) => (
                    <span
                      key={fmt}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-900"
                    >
                      {fmt}
                      {tiktokOptions.formats.length > 1 && (
                        <button
                          type="button"
                          disabled={savingOpt}
                          onClick={() =>
                            void updateTikTokOptionList(
                              "tiktokFormats",
                              tiktokOptions.formats.filter((x) => x !== fmt)
                            )
                          }
                          title={`Xóa format ${fmt}`}
                          className="text-sky-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newFormatDraft}
                    onChange={(e) => setNewFormatDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !isImeComposingKeyEvent(e) &&
                        newFormatDraft.trim()
                      ) {
                        e.preventDefault();
                        const val = newFormatDraft.trim();
                        if (
                          !tiktokOptions.formats.some(
                            (x) => x.toLowerCase() === val.toLowerCase()
                          )
                        ) {
                          void updateTikTokOptionList("tiktokFormats", [
                            ...tiktokOptions.formats,
                            val,
                          ]);
                        }
                        setNewFormatDraft("");
                      }
                    }}
                    placeholder="Thêm bối cảnh / format mới..."
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingOpt || !newFormatDraft.trim()}
                    onClick={() => {
                      const val = newFormatDraft.trim();
                      if (!val) return;
                      if (
                        !tiktokOptions.formats.some(
                          (x) => x.toLowerCase() === val.toLowerCase()
                        )
                      ) {
                        void updateTikTokOptionList("tiktokFormats", [
                          ...tiktokOptions.formats,
                          val,
                        ]);
                      }
                      setNewFormatDraft("");
                    }}
                    className="rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                  >
                    + Thêm
                  </button>
                </div>
              </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          PHẦN 2: HỒ SƠ THÔNG TIN LÕI DỰ ÁN (DÙNG CHUNG TOÀN DỰ ÁN)
         ================================================================= */}
      {(isFacebook || overviewSection === "CORE") && (
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-600" />
                {isFacebook
                  ? `Tổng Quan Dự Án — ${project.name}`
                  : `Thông tin lõi Dự Án — ${project.name}`}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                <Sparkles className="w-3 h-3" />
                Dùng chung mọi nền tảng
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(
                  normalizeProjectOverview(
                    project.overviewJson,
                    project.description
                  )
                );
                setEditingCore((v) => !v);
              }}
              className="rounded-xl clay-btn-ocean px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {editingCore ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <Pencil className="w-3.5 h-3.5" />
              )}
              {editingCore ? "Đóng" : "Chỉnh sửa lõi"}
            </button>
          </div>
        </div>

        {editingCore ? (
          <form onSubmit={handleSaveCore} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  1. Sản phẩm / Dịch vụ cốt lõi
                </label>
                <textarea
                  rows={3}
                  value={form.productSummary}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, productSummary: e.target.value }))
                  }
                  placeholder="Mô tả ngắn gọn dịch vụ/sản phẩm chính, gói bán, mức giá tham khảo..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  2. Chân dung khách hàng mục tiêu (Target Audience)
                </label>
                <textarea
                  rows={3}
                  value={form.targetAudience}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, targetAudience: e.target.value }))
                  }
                  placeholder="Chủ shop, chủ thương hiệu, độ tuổi, hành vi, trình độ..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  3. Nỗi đau &amp; Insight khách hàng
                </label>
                <textarea
                  rows={3}
                  value={form.painPoints}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, painPoints: e.target.value }))
                  }
                  placeholder="Tốn chi phí tự setup, thiếu host, live đều không ra đơn, sợ mất bảo mật..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  4. Điểm khác biệt nổi bật (USP)
                </label>
                <textarea
                  rows={3}
                  value={form.usp}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, usp: e.target.value }))
                  }
                  placeholder="Phòng live chuẩn studio từ A-Z, chi phí hợp lý, hỗ trợ thumbnail & voucher..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  5. Giọng văn (Tone &amp; Voice) &amp; Cách xưng hô (Fanpage / Chung)
                </label>
                <textarea
                  rows={3}
                  value={form.toneAndVoice}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, toneAndVoice: e.target.value }))
                  }
                  placeholder="Chuyên gia gần gũi, thẳng thắn, thực chiến..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  6. Lưu ý bắt buộc / Từ khóa tránh vi phạm
                </label>
                <textarea
                  rows={3}
                  value={form.forbiddenNotes}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, forbiddenNotes: e.target.value }))
                  }
                  placeholder="Tránh cam kết doanh thu tuyệt đối, lưu ý chính sách nền tảng..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Bộ Hashtag mặc định (Facebook / Chung)
                </label>
                <input
                  type="text"
                  value={form.hashtagsDefault}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, hashtagsDefault: e.target.value }))
                  }
                  placeholder="#MetaEcom #Livestream #SetupLivestream"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Link Plan Sheet / Tài liệu gốc (nếu muốn tham chiếu thêm)
                </label>
                <input
                  type="url"
                  value={form.planSheetUrl}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, planSheetUrl: e.target.value }))
                  }
                  placeholder="https://docs.google.com/spreadsheets/..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCore(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingCore}
                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCore ? "Đang lưu..." : "Lưu Tổng Quan Dự Án"}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {[
              {
                title: "📦 Sản phẩm / Dịch vụ cốt lõi",
                value: initialOverview.productSummary,
                accent: "bg-blue-50/60 border-blue-200",
              },
              {
                title: "🎯 Chân dung khách hàng",
                value: initialOverview.targetAudience,
                accent: "bg-emerald-50/60 border-emerald-200",
              },
              {
                title: "💡 Nỗi đau & Insight chính",
                value: initialOverview.painPoints,
                accent: "bg-rose-50/60 border-rose-200",
              },
              {
                title: "⭐ USP & Lợi thế nổi bật",
                value: initialOverview.usp,
                accent: "bg-amber-50/70 border-amber-200",
              },
              {
                title: "🗣️ Tone & Voice / Xưng hô",
                value: initialOverview.toneAndVoice,
                accent: "bg-violet-50/60 border-violet-200",
              },
              {
                title: "⚠️ Lưu ý / Từ khóa tránh",
                value: initialOverview.forbiddenNotes,
                accent: "bg-slate-50 border-slate-200",
              },
            ].map((card) => {
              const hasValue = Boolean(card.value.trim());
              return (
                <div
                  key={card.title}
                  className={`rounded-xl border p-3 space-y-1 ${
                    hasValue
                      ? card.accent
                      : "bg-slate-50/50 border-dashed border-slate-200/90"
                  }`}
                >
                  <div className="font-extrabold text-slate-800 text-[12px]">
                    {card.title}
                  </div>
                  {hasValue ? (
                    <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                      {card.value}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">Chưa nhập</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {isFacebook &&
          (initialOverview.hashtagsDefault || initialOverview.planSheetUrl) &&
          !editingCore && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              {initialOverview.hashtagsDefault && (
                <div className="text-slate-700">
                  <span className="font-bold text-slate-900 mr-1.5">
                    # Hashtag mặc định:
                  </span>
                  <span className="font-mono text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg">
                    {initialOverview.hashtagsDefault}
                  </span>
                </div>
              )}
              {initialOverview.planSheetUrl && (
                <a
                  href={initialOverview.planSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Mở Google Sheet gốc
                </a>
              )}
            </div>
          )}

        {/* Bộ Option riêng cho Facebook / Fanpage — thu gọn gọn gàng */}
        {isFacebook && (
          <div className="pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setOptionsExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5 text-indigo-600" />
                Bộ Option Facebook ({projectOptions.routes.length} tuyến · {projectOptions.platforms.length} nền tảng · {projectOptions.formats.length} format)
                {optionsExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {onOpenOptionsModal && (
                <button
                  type="button"
                  onClick={() => onOpenOptionsModal("ROUTES")}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Settings2 className="w-3 h-3" />
                  Tùy chỉnh Option
                </button>
              )}
            </div>
            {optionsExpanded && (
            <div className="mt-2.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Tuyến nội dung ({projectOptions.routes.length})
                  </span>
                  {onOpenOptionsModal && (
                    <button
                      type="button"
                      onClick={() => onOpenOptionsModal("ROUTES")}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {projectOptions.routes.map((r) => {
                    const meta = getContentRouteMeta(r);
                    return (
                      <span
                        key={r}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                      >
                        {r}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Nền tảng ({projectOptions.platforms.length})
                  </span>
                  {onOpenOptionsModal && (
                    <button
                      type="button"
                      onClick={() => onOpenOptionsModal("PLATFORMS")}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {projectOptions.platforms.map((p) => (
                    <span
                      key={p}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                    >
                      <PlatformLogo platform={p} size="xs" />
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Format ({projectOptions.formats.length})
                  </span>
                  {onOpenOptionsModal && (
                    <button
                      type="button"
                      onClick={() => onOpenOptionsModal("FORMATS")}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {projectOptions.formats.map((f) => {
                    const meta = getPostFormatMeta(f);
                    return (
                      <span
                        key={f}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                      >
                        {f}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
