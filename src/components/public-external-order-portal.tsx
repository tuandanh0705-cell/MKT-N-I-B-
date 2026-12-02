"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clapperboard,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileCheck2,
  Film,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquareText,
  Package,
  PenLine,
  Ruler,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  User,
} from "lucide-react";
import {
  CUSTOM_DIMENSION_PRESETS,
  computeAspectRatioText,
  formatCustomRatioText,
  type CustomDimensionUnit,
} from "@/lib/constants";
import {
  formatVnDateTime,
  getCompliantD7DateTimeLocal,
  getPresetDateTimeLocal,
  parseVnDateTimeLocalToIso,
} from "@/lib/dates";
import {
  EXTERNAL_CHANNEL_PRESETS,
  EXTERNAL_DEPARTMENT_PRESETS,
  EXTERNAL_ORDER_TYPE_OPTIONS,
  type PublicOrderStageInfo,
} from "@/lib/external-order";
import {
  CUSTOM_IMAGE_RATIO_OPTION,
  IMAGE_RATIO_OPTIONS,
  VIDEO_ORDER_KIND_META,
  VIDEO_RATIO_OPTIONS,
  createDefaultEditScript,
  createDefaultShootScript,
  createEmptyMediaBriefItem,
  type MediaBriefItem,
  type VideoOrderKind,
} from "@/lib/media-brief";
import { MediaBriefItemsEditor } from "@/components/media-brief-items-editor";
import { useToast } from "@/components/toast-provider";
import type { TaskType } from "@/generated/prisma/client";

interface PublicProjectItem {
  id: string;
  slug: string;
  name: string;
  color: string;
}

interface TrackedOrderData {
  code: string;
  title: string;
  taskType: TaskType;
  taskTypeLabel: string;
  platform: string;
  quantity: number;
  status: string;
  stage: PublicOrderStageInfo;
  dueAt: string | null;
  isRushOrder: boolean;
  externalSenderName: string | null;
  externalDepartment: string | null;
  externalPublicNote: string | null;
  projectName: string;
  projectColor: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  deliverables: Array<{
    id: string;
    kind: string;
    label: string;
    url: string;
    createdAt: string;
  }>;
}

interface SubmittedReceipt {
  code: string;
  trackPath: string;
  title: string;
  dueAt: string | null;
  isRushOrder: boolean;
  ruleD7Warning: string | null;
  projectName: string;
}

interface PublicExternalOrderPortalProps {
  initialEnabled: boolean;
  projects: PublicProjectItem[];
  initialTrackCode: string;
  initialTab: "SUBMIT" | "TRACK";
}

const TRACK_STEPS = [
  { step: 1, title: "Tiếp nhận & Duyệt Brief", short: "Tiếp nhận" },
  { step: 2, title: "Đang sản xuất", short: "Sản xuất" },
  { step: 3, title: "Kiểm duyệt QC", short: "Duyệt QC" },
  { step: 4, title: "Hoàn thành & Bàn giao", short: "Bàn giao" },
] as const;

function evaluateClientD7(dueAtLocal: string): {
  isRush: boolean;
  fallsOnWeekend: boolean;
  message: string | null;
} {
  const iso = parseVnDateTimeLocalToIso(dueAtLocal);
  if (!iso) return { isRush: false, fallsOnWeekend: false, message: null };
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) {
    return { isRush: false, fallsOnWeekend: false, message: null };
  }
  const diffHours = (due.getTime() - Date.now()) / (1000 * 60 * 60);
  const isRush = diffHours < 7 * 24;
  const vnStr = due.toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" });
  const day = new Date(vnStr).getDay();
  const fallsOnWeekend = day === 0 || day === 6;

  const reasons: string[] = [];
  if (isRush) {
    reasons.push("Đặt dưới 7 ngày — đơn sẽ gắn nhãn ⚡ GẤP để Leader xét duyệt");
  }
  if (fallsOnWeekend) {
    reasons.push("Rơi vào Thứ 7 / Chủ Nhật (Team Media nghỉ cuối tuần)");
  }
  return {
    isRush,
    fallsOnWeekend,
    message: reasons.length > 0 ? reasons.join(" • ") : null,
  };
}

export function PublicExternalOrderPortal({
  initialEnabled,
  projects,
  initialTrackCode,
  initialTab,
}: PublicExternalOrderPortalProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<"SUBMIT" | "TRACK">(initialTab);

  // Phần 01: Thông tin chung
  const [title, setTitle] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderDepartment, setSenderDepartment] = useState<string>(
    EXTERNAL_DEPARTMENT_PRESETS[0]
  );
  const [senderContact, setSenderContact] = useState("");
  const [taskType, setTaskType] = useState<TaskType>("MEDIA_IMAGE");
  const [videoKind, setVideoKind] = useState<VideoOrderKind>("SHOOT_AND_EDIT");
  const [projectId, setProjectId] = useState("");
  const [platform, setPlatform] = useState<string>("Fanpage");
  const [dueAt, setDueAt] = useState(() => getCompliantD7DateTimeLocal(17, 30));
  const [rushReason, setRushReason] = useState("");
  const [description, setDescription] = useState("");
  const [honeypot, setHoneypot] = useState("");

  // Kích thước chung (cùng dòng với Deadline)
  const [sizeSelect, setSizeSelect] = useState<string>(IMAGE_RATIO_OPTIONS[0]);
  const [customWidth, setCustomWidth] = useState("1080");
  const [customHeight, setCustomHeight] = useState("1350");
  const [customUnit, setCustomUnit] = useState<CustomDimensionUnit>("px");
  const [customNote, setCustomNote] = useState("");

  // Phần 02: Dùng CHUNG MediaBriefItemsEditor (dạng thẻ Ảnh 1, Ảnh 2... đồng bộ 100% với nội bộ)
  const [briefItems, setBriefItems] = useState<MediaBriefItem[]>(() => [
    createEmptyMediaBriefItem(
      false,
      IMAGE_RATIO_OPTIONS[0],
      undefined,
      undefined,
      "pub-mb-initial-0"
    ),
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);

  // Tab Tra cứu tiến độ
  const [trackCodeInput, setTrackCodeInput] = useState(initialTrackCode);
  const [loadingTrack, setLoadingTrack] = useState(Boolean(initialTrackCode));
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrderData | null>(
    null
  );

  const d7Status = useMemo(() => evaluateClientD7(dueAt), [dueAt]);
  const isMediaType = taskType === "MEDIA_IMAGE" || taskType === "MEDIA_VIDEO";
  const isVideoType = taskType === "MEDIA_VIDEO";
  const isCustomSize =
    taskType === "MEDIA_IMAGE" && sizeSelect === CUSTOM_IMAGE_RATIO_OPTION;

  const resolvedSizeSpec = useMemo(() => {
    if (!isMediaType) return "";
    if (isCustomSize) {
      const w = Number(customWidth);
      const h = Number(customHeight);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return formatCustomRatioText(w, h, customUnit, customNote);
      }
      return customNote.trim() || "Kích thước tùy chỉnh";
    }
    return sizeSelect;
  }, [
    isMediaType,
    isCustomSize,
    customWidth,
    customHeight,
    customUnit,
    customNote,
    sizeSelect,
  ]);

  const customRatioPreview = useMemo(() => {
    const w = Number(customWidth);
    const h = Number(customHeight);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return "";
    }
    return computeAspectRatioText(w, h);
  }, [customWidth, customHeight]);

  function applyCommonSizeToItems(nextRatio: string) {
    if (!nextRatio) return;
    setBriefItems((prev) => prev.map((it) => ({ ...it, ratio: nextRatio })));
  }

  function handleChangeCommonSizeSelect(nextVal: string) {
    const prevResolved = resolvedSizeSpec;
    setSizeSelect(nextVal);
    if (nextVal !== CUSTOM_IMAGE_RATIO_OPTION) {
      setBriefItems((prev) =>
        prev.map((it) =>
          it.ratio === prevResolved ? { ...it, ratio: nextVal } : it
        )
      );
    }
  }

  async function lookupOrder(codeToLookup: string) {
    const cleaned = codeToLookup.trim();
    if (!cleaned) {
      setTrackError("Vui lòng nhập mã đơn cần tra cứu.");
      setTrackedOrder(null);
      return;
    }
    setLoadingTrack(true);
    setTrackError(null);
    try {
      const res = await fetch(
        `/api/intake/public?code=${encodeURIComponent(cleaned)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setTrackedOrder(null);
        setTrackError(data.error || "Không tìm thấy đơn hàng.");
        return;
      }
      setTrackedOrder(data.order);
      if (typeof window !== "undefined") {
        const nextUrl = `/order-ngoai?code=${encodeURIComponent(data.order.code)}`;
        window.history.replaceState(null, "", nextUrl);
      }
    } catch {
      setTrackError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
      setTrackedOrder(null);
    } finally {
      setLoadingTrack(false);
    }
  }

  useEffect(() => {
    if (!initialTrackCode) return;
    let active = true;
    fetch(`/api/intake/public?code=${encodeURIComponent(initialTrackCode)}`)
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setTrackedOrder(null);
          setTrackError(data.error || "Không tìm thấy đơn hàng.");
        } else {
          setTrackedOrder(data.order);
          setTrackError(null);
        }
      })
      .catch(() => {
        if (active) setTrackError("Lỗi kết nối máy chủ.");
      })
      .finally(() => {
        if (active) setLoadingTrack(false);
      });
    return () => {
      active = false;
    };
  }, [initialTrackCode]);

  function handleSelectTaskType(nextType: TaskType) {
    setTaskType(nextType);
    if (nextType === "MEDIA_VIDEO") {
      const nextRatio = VIDEO_RATIO_OPTIONS[0];
      setSizeSelect(nextRatio);
      if (platform === "Fanpage") setPlatform("TikTok");
      setBriefItems((prev) =>
        prev.map((it) => {
          const nextKind = it.videoKind || videoKind;
          return {
            ...it,
            ratio: nextRatio,
            videoKind: nextKind,
            shootScript:
              nextKind === "SHOOT_AND_EDIT"
                ? it.shootScript ?? createDefaultShootScript()
                : it.shootScript,
            editScript:
              nextKind === "EDIT_ONLY"
                ? it.editScript ?? createDefaultEditScript()
                : it.editScript,
          };
        })
      );
    } else if (nextType === "MEDIA_IMAGE") {
      const nextRatio = IMAGE_RATIO_OPTIONS[0];
      setSizeSelect(nextRatio);
      setBriefItems((prev) =>
        prev.map((it) => ({ ...it, ratio: nextRatio }))
      );
    }
  }

  function handleSwitchVideoKind(nextKind: VideoOrderKind) {
    setVideoKind(nextKind);
    setBriefItems((prev) =>
      prev.map((it) => ({
        ...it,
        videoKind: nextKind,
        shootScript:
          nextKind === "SHOOT_AND_EDIT"
            ? it.shootScript ?? createDefaultShootScript()
            : it.shootScript,
        editScript:
          nextKind === "EDIT_ONLY"
            ? it.editScript ?? createDefaultEditScript()
            : it.editScript,
      }))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (!title.trim()) {
      setSubmitError("Vui lòng nhập tên yêu cầu / ấn phẩm.");
      return;
    }
    if (!senderName.trim() || !senderDepartment.trim() || !senderContact.trim()) {
      setSubmitError(
        "Vui lòng điền đầy đủ Người đặt, Phòng ban và SĐT / Zalo / Email."
      );
      return;
    }

    const preparedBriefItems = isMediaType
      ? briefItems.map((item) => {
          const common = {
            id: item.id,
            ratio: item.ratio || resolvedSizeSpec,
            sampleUrl: (item.sampleUrl || "").trim(),
            ref: (item.sampleUrl || "").trim(),
            note: (item.note || "").trim(),
            content: (item.content || "").trim(),
          };
          if (isVideoType) {
            const effectiveKind = item.videoKind || videoKind;
            return {
              ...common,
              videoKind: effectiveKind,
              shootScript:
                effectiveKind === "SHOOT_AND_EDIT"
                  ? item.shootScript ?? createDefaultShootScript()
                  : item.shootScript,
              editScript:
                effectiveKind === "EDIT_ONLY"
                  ? item.editScript ?? createDefaultEditScript()
                  : item.editScript,
            };
          }
          return {
            ...common,
            mainText: (item.mainText || "").trim(),
            subText: (item.subText || "").trim(),
            illustration: (item.illustration || "").trim(),
          };
        })
      : undefined;

    const effectiveQuantity = isMediaType ? Math.max(1, briefItems.length) : 1;

    setSubmitting(true);
    try {
      const res = await fetch("/api/intake/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          website: honeypot,
          senderName: senderName.trim(),
          senderDepartment: senderDepartment.trim(),
          senderContact: senderContact.trim(),
          taskType,
          videoKind: isVideoType ? videoKind : undefined,
          projectId: projectId || undefined,
          title: title.trim(),
          quantity: effectiveQuantity,
          platform,
          dueAt,
          rushReason: d7Status.isRush ? rushReason.trim() : "",
          description: description.trim(),
          sizeSpec: resolvedSizeSpec,
          briefItems: preparedBriefItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Không gửi được yêu cầu. Vui lòng thử lại.");
        return;
      }

      setReceipt({
        code: data.code,
        trackPath: data.trackPath,
        title: data.task.title,
        dueAt: data.task.dueAt,
        isRushOrder: data.task.isRushOrder,
        ruleD7Warning: data.ruleD7Warning,
        projectName: data.task.projectName,
      });
      setTrackCodeInput(data.code);
      showToast(`Đã gửi đơn ${data.code} thành công tới Team Marketing!`);
    } catch {
      setSubmitError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetFormForAnother() {
    setReceipt(null);
    setTitle("");
    setDescription("");
    setRushReason("");
    setBriefItems([
      createEmptyMediaBriefItem(
        isVideoType,
        resolvedSizeSpec || undefined,
        undefined,
        isVideoType ? videoKind : undefined
      ),
    ]);
    setDueAt(getCompliantD7DateTimeLocal(17, 30));
    setSubmitError(null);
  }

  function copyText(text: string, msg: string) {
    navigator.clipboard?.writeText(text);
    showToast(msg);
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50/60 via-slate-50 to-slate-100/80 pb-12">
      {/* Header chuẩn thương hiệu */}
      <header className="sticky top-0 z-30 border-b border-amber-200/80 bg-[#0B2545] text-white shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-[#0B2545] font-black text-lg flex items-center justify-center shadow-xs shrink-0">
              M
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black tracking-tight truncate">
                Meta Ecom — Design Brief &amp; Order Marketing
              </div>
              <div className="text-[11px] text-amber-200/90 truncate">
                Biểu mẫu đồng bộ cho Phòng ban ngoài Team MKT (Không cần đăng nhập)
              </div>
            </div>
          </div>

          <Link
            href="/login"
            className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap transition shrink-0"
          >
            Team MKT đăng nhập →
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {/* Banner Quy định D-7 gọn */}
        <div className="rounded-2xl border-2 border-orange-200 bg-white p-3.5 sm:p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center shrink-0 mt-0.5">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="text-xs text-slate-700 space-y-0.5">
              <div className="font-extrabold text-slate-900">
                Quy định đặt Order phòng ban ngoài (Chuẩn D-7)
              </div>
              <p className="text-slate-600 leading-relaxed">
                Đặt trước tối thiểu{" "}
                <strong className="text-orange-700">7 ngày</strong> (tránh T7/CN).
                Đơn gấp dưới 7 ngày vẫn được tiếp nhận kèm nhãn{" "}
                <strong className="text-rose-700">⚡ GẤP</strong> để Leader xét duyệt ưu
                tiên.
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-bold text-emerald-800 shrink-0 self-start sm:self-center">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Cấp mã tra cứu tự động
          </div>
        </div>

        {/* 2 Tab chính: Gửi đơn / Tra cứu */}
        <div className="bg-white rounded-2xl border border-slate-200 p-1.5 inline-flex w-full sm:w-auto shadow-xs">
          <button
            type="button"
            data-testid="public-tab-submit"
            onClick={() => setActiveTab("SUBMIT")}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
              activeTab === "SUBMIT"
                ? "bg-[#0B2545] text-amber-300 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <Send className="w-4 h-4" />
            Gửi Order mới
          </button>
          <button
            type="button"
            data-testid="public-tab-track"
            onClick={() => setActiveTab("TRACK")}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
              activeTab === "TRACK"
                ? "bg-[#0B2545] text-amber-300 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <Search className="w-4 h-4" />
            Tra cứu tiến độ đơn
          </button>
        </div>

        {/* TAB 1: FORM GỬI ĐƠN */}
        {activeTab === "SUBMIT" && (
          <>
            {!initialEnabled ? (
              <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-base font-extrabold text-amber-950">
                  Cổng nhận Order trực tuyến hiện đang tạm đóng
                </h2>
                <p className="text-xs sm:text-sm text-amber-800 max-w-md mx-auto">
                  Leader Marketing đang tạm khóa tiếp nhận đơn mới qua biểu mẫu công
                  khai. Anh/chị vui lòng liên hệ trực tiếp Team Marketing hoặc tra cứu
                  tiến độ các đơn đã gửi trước đó.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("TRACK")}
                  className="rounded-xl bg-[#0B2545] hover:bg-slate-800 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  Chuyển sang Tra cứu tiến độ đơn
                </button>
              </div>
            ) : receipt ? (
              <div
                data-testid="public-order-receipt"
                className="rounded-2xl border-2 border-emerald-300 bg-white p-6 sm:p-8 shadow-sm space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Đã tiếp nhận thành công — Đã báo Leader Marketing
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-slate-900">
                      {receipt.title}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Hạng mục: <strong>{receipt.projectName}</strong>
                      {receipt.dueAt
                        ? ` • Deadline mong muốn: ${formatVnDateTime(receipt.dueAt)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-900 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      Mã tra cứu tiến độ của bạn (hãy lưu lại)
                    </div>
                    <div
                      data-testid="public-receipt-code"
                      className="text-2xl sm:text-3xl font-mono font-black tracking-wide text-white mt-0.5"
                    >
                      {receipt.code}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(receipt.code, `Đã copy mã đơn ${receipt.code}!`)
                      }
                      className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy mã đơn
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const fullUrl =
                          typeof window !== "undefined"
                            ? `${window.location.origin}${receipt.trackPath}`
                            : receipt.trackPath;
                        copyText(fullUrl, "Đã copy link tra cứu tiến độ!");
                      }}
                      className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Copy link tra cứu
                    </button>
                  </div>
                </div>

                {receipt.ruleD7Warning && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Lưu ý tiến độ gấp:</strong> {receipt.ruleD7Warning}.
                      Leader MKT đã nhận cảnh báo ưu tiên và sẽ phản hồi trực tiếp qua
                      liên hệ của anh/chị.
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={resetFormForAnother}
                    className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    + Gửi thêm Order khác
                  </button>
                  <button
                    type="button"
                    data-testid="public-view-tracked-btn"
                    onClick={() => {
                      setActiveTab("TRACK");
                      lookupOrder(receipt.code);
                    }}
                    className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Xem trạng thái đơn này ngay
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5"
              >
                {/* Honeypot chống spam */}
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />

                {submitError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {submitError}
                  </div>
                )}

                {/* =========================================================
                    01. THÔNG TIN CHUNG
                   ========================================================= */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-orange-100 text-orange-700 text-xs font-black flex items-center justify-center">
                        01
                      </span>
                      <h2 className="text-sm font-extrabold text-slate-900">
                        Thông tin chung
                      </h2>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      Các mục có dấu <strong className="text-rose-500">*</strong> là bắt buộc
                    </span>
                  </div>

                  {/* Tên yêu cầu / ấn phẩm */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tên yêu cầu / Ấn phẩm <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      data-testid="public-order-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="VD: Bộ ảnh ưu đãi tháng 12 / Standee Hội thảo Khách hàng"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {/* Người đặt + SĐT/Zalo */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Người đặt <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          data-testid="public-sender-name"
                          value={senderName}
                          onChange={(e) => setSenderName(e.target.value)}
                          placeholder="VD: Nguyễn Văn Minh"
                          className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        SĐT / Zalo / Email liên hệ <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        data-testid="public-sender-contact"
                        value={senderContact}
                        onChange={(e) => setSenderContact(e.target.value)}
                        placeholder="VD: 0912 345 678 (Zalo)"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Phòng ban / Bộ phận: Agency, BD, UNI, MCN, HR/KT */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Phòng ban / Bộ phận <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {EXTERNAL_DEPARTMENT_PRESETS.map((dept) => {
                        const active = senderDepartment === dept;
                        return (
                          <button
                            key={dept}
                            type="button"
                            data-testid={`public-dept-chip-${dept}`}
                            onClick={() => setSenderDepartment(dept)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                              active
                                ? "border-orange-500 bg-orange-600 text-white shadow-2xs"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {dept}
                          </button>
                        );
                      })}
                    </div>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        data-testid="public-sender-dept"
                        value={senderDepartment}
                        onChange={(e) => setSenderDepartment(e.target.value)}
                        placeholder="Hoặc tự nhập phòng ban khác..."
                        className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Loại ấn phẩm */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Loại ấn phẩm <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {EXTERNAL_ORDER_TYPE_OPTIONS.map((opt) => {
                        const selected = taskType === opt.value;
                        const Icon =
                          opt.value === "MEDIA_IMAGE"
                            ? ImageIcon
                            : opt.value === "MEDIA_VIDEO"
                              ? Film
                              : opt.value === "CONTENT_SOCIAL"
                                ? PenLine
                                : Package;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            data-testid={`public-task-type-${opt.value}`}
                            onClick={() => handleSelectTaskType(opt.value)}
                            className={`rounded-xl border-2 px-3 py-2.5 text-left transition cursor-pointer flex items-center gap-2 ${
                              selected
                                ? "border-blue-500 bg-blue-50/75 text-blue-950 shadow-2xs"
                                : "border-slate-200 bg-white hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                selected
                                  ? "bg-blue-600 text-white"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-xs font-extrabold leading-tight">
                              {opt.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {isVideoType && (
                      <div className="space-y-1.5 pt-1">
                        <label className="block text-xs font-bold text-slate-700">
                          Phân loại Order Video <span className="text-rose-500">*</span>
                        </label>
                        <div
                          role="radiogroup"
                          aria-label="Phân loại Order Video"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={videoKind === "SHOOT_AND_EDIT"}
                            data-testid="public-video-kind-shoot"
                            onClick={() => handleSwitchVideoKind("SHOOT_AND_EDIT")}
                            className={`rounded-xl border-2 px-3 py-2.5 text-left transition cursor-pointer flex items-center gap-2.5 ${
                              videoKind === "SHOOT_AND_EDIT"
                                ? "border-emerald-600 bg-emerald-50/75 text-emerald-950 shadow-2xs"
                                : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${
                                videoKind === "SHOOT_AND_EDIT"
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              <Clapperboard className="w-4 h-4" />
                            </span>
                            <span className="text-xs font-extrabold">
                              {VIDEO_ORDER_KIND_META.SHOOT_AND_EDIT.label}
                            </span>
                          </button>

                          <button
                            type="button"
                            role="radio"
                            aria-checked={videoKind === "EDIT_ONLY"}
                            data-testid="public-video-kind-edit"
                            onClick={() => handleSwitchVideoKind("EDIT_ONLY")}
                            className={`rounded-xl border-2 px-3 py-2.5 text-left transition cursor-pointer flex items-center gap-2.5 ${
                              videoKind === "EDIT_ONLY"
                                ? "border-violet-600 bg-violet-50/75 text-violet-950 shadow-2xs"
                                : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${
                                videoKind === "EDIT_ONLY"
                                  ? "bg-violet-600 text-white"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              <Scissors className="w-4 h-4" />
                            </span>
                            <span className="text-xs font-extrabold">
                              {VIDEO_ORDER_KIND_META.EDIT_ONLY.label}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Kênh truyền thông & Dự án liên quan */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Kênh truyền thông / Mục đích
                      </label>
                      <select
                        value={platform}
                        onChange={(e) => setPlatform(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                      >
                        {EXTERNAL_CHANNEL_PRESETS.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Dự án liên quan (tùy chọn)
                      </label>
                      <select
                        value={projectId}
                        onChange={(e) => setProjectId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                      >
                        <option value="">Chung — Đơn Ngoài Team</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Kích thước chung & Deadline trên CÙNG 1 DÒNG */}
                  <div
                    data-testid="public-size-deadline-row"
                    className={`grid grid-cols-1 ${
                      isMediaType ? "md:grid-cols-2" : ""
                    } gap-3 items-start`}
                  >
                    {/* Cột trái: Kích thước chung */}
                    {isMediaType && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 h-full">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                            <Ruler className="w-3.5 h-3.5 text-amber-600" />
                            {isVideoType
                              ? "Tỷ lệ / Định dạng video chung"
                              : "Kích thước chung"}
                          </label>
                          <button
                            type="button"
                            onClick={() => applyCommonSizeToItems(resolvedSizeSpec)}
                            className="text-[10.5px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md px-2 py-0.5 cursor-pointer"
                          >
                            Áp dụng cho tất cả ({briefItems.length})
                          </button>
                        </div>

                        <select
                          data-testid="public-size-select"
                          value={sizeSelect}
                          onChange={(e) =>
                            handleChangeCommonSizeSelect(e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                        >
                          {(isVideoType
                            ? VIDEO_RATIO_OPTIONS
                            : IMAGE_RATIO_OPTIONS
                          ).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt === CUSTOM_IMAGE_RATIO_OPTION
                                ? "✏️ Kích thước tùy chỉnh (Rộng × Cao)..."
                                : opt}
                            </option>
                          ))}
                        </select>

                        {isCustomSize && (
                          <div
                            data-testid="public-custom-size-panel"
                            className="rounded-xl border border-amber-300 bg-amber-50/80 p-2.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={50000}
                                step="any"
                                data-testid="public-custom-width"
                                value={customWidth}
                                onChange={(e) => setCustomWidth(e.target.value)}
                                placeholder="Rộng"
                                className="w-20 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold"
                              />
                              <span className="font-black text-amber-700">×</span>
                              <input
                                type="number"
                                min={1}
                                max={50000}
                                step="any"
                                data-testid="public-custom-height"
                                value={customHeight}
                                onChange={(e) => setCustomHeight(e.target.value)}
                                placeholder="Cao"
                                className="w-20 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold"
                              />
                              <select
                                data-testid="public-custom-unit"
                                value={customUnit}
                                onChange={(e) =>
                                  setCustomUnit(
                                    e.target.value as CustomDimensionUnit
                                  )
                                }
                                className="rounded-lg border border-amber-300 bg-white px-1.5 py-1 text-xs font-bold"
                              >
                                <option value="px">px</option>
                                <option value="cm">cm</option>
                                <option value="mm">mm</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomWidth(customHeight);
                                  setCustomHeight(customWidth);
                                }}
                                title="Đảo chiều Ngang ↔ Dọc"
                                className="rounded-lg border border-amber-300 bg-white hover:bg-amber-100 p-1 text-amber-800 cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                              {customRatioPreview && (
                                <span className="text-[11px] font-bold text-amber-900">
                                  ~{customRatioPreview}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {CUSTOM_DIMENSION_PRESETS.map((p) => (
                                <button
                                  key={p.label}
                                  type="button"
                                  onClick={() => {
                                    const wStr = String(p.width);
                                    const hStr = String(p.height);
                                    const noteStr = p.label.split("(")[0].trim();
                                    setCustomWidth(wStr);
                                    setCustomHeight(hStr);
                                    setCustomUnit(p.unit);
                                    setCustomNote(noteStr);
                                    applyCommonSizeToItems(
                                      formatCustomRatioText(
                                        p.width,
                                        p.height,
                                        p.unit,
                                        noteStr
                                      )
                                    );
                                  }}
                                  className="rounded-md border border-amber-200 bg-white hover:bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-950 cursor-pointer"
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>

                            <input
                              type="text"
                              value={customNote}
                              onChange={(e) => setCustomNote(e.target.value)}
                              placeholder="Ghi chú thêm (vd: Standee xỏ khuyên 4 góc...)"
                              className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Cột phải: Deadline mong muốn */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 h-full">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <label className="text-xs font-extrabold text-slate-800">
                          Deadline mong muốn <span className="text-rose-500">*</span>
                        </label>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDueAt(getCompliantD7DateTimeLocal(17, 30))
                            }
                            className="rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-800 cursor-pointer"
                          >
                            Chuẩn D-7
                          </button>
                          {[
                            { label: "+10 ngày", days: 10 },
                            { label: "+3 ngày (Gấp)", days: 3 },
                          ].map((preset) => (
                            <button
                              key={preset.days}
                              type="button"
                              onClick={() =>
                                setDueAt(
                                  getPresetDateTimeLocal(preset.days, 17, 30)
                                )
                              }
                              className="rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-700 cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <input
                        type="datetime-local"
                        required
                        data-testid="public-due-at"
                        value={dueAt}
                        onChange={(e) => setDueAt(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold"
                      />

                      {d7Status.message ? (
                        <div
                          data-testid="public-d7-warning"
                          className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 space-y-1.5"
                        >
                          <div className="flex items-start gap-1.5 text-[11px] font-bold text-rose-800">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                            <span>{d7Status.message}</span>
                          </div>
                          {d7Status.isRush && (
                            <input
                              type="text"
                              value={rushReason}
                              onChange={(e) => setRushReason(e.target.value)}
                              placeholder="Nhập lý do cần gấp để Leader MKT ưu tiên..."
                              className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
                            />
                          )}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          Đạt chuẩn đặt trước tối thiểu 7 ngày (D-7).
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Yêu cầu chung / Brand guideline */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Yêu cầu chung / Brand guideline (tông màu, phong cách, lưu ý bắt buộc)
                    </label>
                    <textarea
                      rows={2}
                      data-testid="public-order-desc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="VD: Tông màu xanh navy + vàng gold thương hiệu, phong cách hiện đại, bắt buộc có logo đối tác..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </section>

                {/* =========================================================
                    02. CHI TIẾT TỪNG ẢNH / KỊCH BẢN VIDEO (Đồng bộ 100% nội bộ)
                   ========================================================= */}
                {isMediaType && (
                  <section
                    data-testid="public-brief-section-2"
                    className="pt-4 border-t border-slate-100 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center ${
                            isVideoType
                              ? "bg-violet-100 text-violet-700"
                              : "bg-blue-100 text-blue-700"
                          }`}
                        >
                          02
                        </span>
                        <h2 className="text-sm font-extrabold text-slate-900">
                          {isVideoType
                            ? `Kịch bản & Chi tiết từng video (${VIDEO_ORDER_KIND_META[videoKind].label})`
                            : "Chi tiết từng ảnh (Đồng bộ mẫu Design Brief chuẩn)"}
                        </h2>
                      </div>
                    </div>

                    <MediaBriefItemsEditor
                      items={briefItems}
                      onChange={setBriefItems}
                      isVideo={isVideoType}
                      defaultItemRatio={resolvedSizeSpec}
                      defaultVideoKind={videoKind}
                      showItemVideoKindSwitcher={false}
                      compact={false}
                    />
                  </section>
                )}

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500">
                    Sau khi gửi, hệ thống tự tạo <strong>Mã đơn</strong>, đổ chi tiết
                    vào bảng Brief và báo ngay tới Leader Team Marketing.
                  </p>
                  <button
                    type="submit"
                    data-testid="public-submit-order-btn"
                    disabled={submitting}
                    className="w-full sm:w-auto rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white px-6 py-3 text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {submitting ? "Đang gửi yêu cầu..." : "Gửi Order cho Team MKT"}
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {/* TAB 2: TRA CỨU TIẾN ĐỘ ĐƠN */}
        {activeTab === "TRACK" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-slate-900">
                Tra cứu tiến độ Order của phòng ban
              </h2>
              <p className="text-xs text-slate-500">
                Nhập mã đơn nhận được sau khi gửi (vd: <code>DNT-EXT-01-42</code>) để
                xem trạng thái xử lý, phản hồi của Leader MKT và link nhận thành phẩm.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupOrder(trackCodeInput);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  data-testid="public-track-input"
                  value={trackCodeInput}
                  onChange={(e) => setTrackCodeInput(e.target.value)}
                  placeholder="Nhập mã đơn (VD: DNT-EXT-01-42)..."
                  className="w-full rounded-xl border border-slate-300 pl-10 pr-3 py-2.5 text-sm font-mono font-bold uppercase focus:border-blue-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                data-testid="public-track-submit-btn"
                disabled={loadingTrack}
                className="rounded-xl bg-[#0B2545] hover:bg-slate-800 disabled:opacity-60 text-white px-5 py-2.5 text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                {loadingTrack ? "Đang tra cứu..." : "Kiểm tra tiến độ"}
              </button>
            </form>

            {trackError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {trackError}
              </div>
            )}

            {trackedOrder && (
              <div
                data-testid="public-tracked-result"
                className="rounded-2xl border-2 border-slate-200 bg-slate-50/50 p-4 sm:p-5 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black rounded-lg bg-slate-900 text-amber-300 px-2.5 py-1">
                        {trackedOrder.code}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${trackedOrder.stage.badgeClass}`}
                      >
                        {trackedOrder.stage.label}
                      </span>
                      {trackedOrder.isRushOrder && (
                        <span className="rounded-full bg-rose-100 border border-rose-200 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-700">
                          ⚡ Đơn Gấp (&lt; 7 ngày)
                        </span>
                      )}
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      {trackedOrder.title}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {trackedOrder.stage.description}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TRACK_STEPS.map((st) => {
                    const reached = trackedOrder.stage.step >= st.step;
                    const isCurrent = trackedOrder.stage.step === st.step;
                    return (
                      <div
                        key={st.step}
                        className={`rounded-xl border p-2.5 text-xs transition ${
                          isCurrent
                            ? "border-blue-500 bg-blue-50 text-blue-900 shadow-2xs"
                            : reached
                              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                              : "border-slate-200 bg-white text-slate-400"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-extrabold">
                          <span
                            className={`w-5 h-5 rounded-full text-[11px] flex items-center justify-center shrink-0 ${
                              isCurrent
                                ? "bg-blue-600 text-white"
                                : reached
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-200 text-slate-500"
                            }`}
                          >
                            {reached && !isCurrent ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              st.step
                            )}
                          </span>
                          <span className="truncate">{st.short}</span>
                        </div>
                        <div className="text-[10px] mt-1 opacity-85 line-clamp-1">
                          {st.title}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {trackedOrder.externalPublicNote && (
                  <div
                    data-testid="public-tracked-note"
                    className="rounded-xl border-2 border-blue-200 bg-blue-50/80 p-3.5 flex items-start gap-2.5"
                  >
                    <MessageSquareText className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="text-xs text-blue-950 space-y-0.5">
                      <div className="font-extrabold text-blue-900">
                        Phản hồi từ Team Marketing:
                      </div>
                      <p className="whitespace-pre-line leading-relaxed">
                        {trackedOrder.externalPublicNote}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-white border border-slate-200 p-3.5 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-400 font-semibold">
                      Phòng ban / Người gửi
                    </div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {trackedOrder.externalDepartment || "Phòng ban ngoài"}
                      {trackedOrder.externalSenderName
                        ? ` — ${trackedOrder.externalSenderName}`
                        : ""}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400 font-semibold">
                      Loại &amp; Số lượng
                    </div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {trackedOrder.taskTypeLabel} ({trackedOrder.quantity})
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400 font-semibold">
                      Deadline dự kiến
                    </div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {trackedOrder.dueAt
                        ? formatVnDateTime(trackedOrder.dueAt)
                        : "Chưa chốt"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400 font-semibold">
                      Cập nhật gần nhất
                    </div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {formatVnDateTime(trackedOrder.updatedAt)}
                    </div>
                  </div>
                </div>

                {trackedOrder.stage.isCompleted && (
                  <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
                      <FileCheck2 className="w-4 h-4 text-emerald-600" />
                      Thành phẩm bàn giao
                    </div>
                    {trackedOrder.deliverables.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {trackedOrder.deliverables.map((d) => (
                          <a
                            key={d.id}
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {d.label || "Mở link thành phẩm"}
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-800">
                        Đơn đã hoàn tất duyệt Final. Nếu chưa thấy link tải bên trên,
                        anh/chị vui lòng liên hệ trực tiếp Team Marketing để nhận file gốc.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
