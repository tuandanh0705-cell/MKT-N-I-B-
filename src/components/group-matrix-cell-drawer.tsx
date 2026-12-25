"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquarePlus,
  Play,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  SkipForward,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { FilterSelectDropdown } from "@/components/filter-select-dropdown";
import { PlatformLogo } from "@/components/platform-logo";
import { useToast } from "@/components/toast-provider";
import { getVnDateString } from "@/lib/dates";
import {
  DISPATCH_STATUS_META,
  GROUP_HEALTH_META,
  GROUP_RULE_META,
  GROUP_TYPE_META,
  SEEDING_OPENER_TONES,
  extractExternalLinksFromText,
  formatGroupPostRecency,
  stripExternalLinksForComment,
  type CommunityGroupHealthValue,
  type CommunityGroupItem,
  type CommunityGroupRuleValue,
  type GroupCommentLogItem,
  type GroupDispatchDeliverable,
  type GroupDispatchItem,
  type GroupDispatchStatusValue,
  type GroupSeedingBundle,
  type SeedingOpenerTone,
} from "@/lib/group-seeding";
import { extractAssetPreviewImageUrl } from "@/lib/output-helpers";
import type { SimpleUser } from "@/types/crm";

export interface MatrixPostColumn {
  key: string;
  taskId: string | null;
  customTitle: string | null;
  code: string | null;
  title: string;
  caption: string | null;
  postFormat: string | null;
  status: string | null;
  scheduledPublishAt: string | null;
  createdAt: string;
  deliverables: GroupDispatchDeliverable[];
  sourceLabel?: string | null;
}

export interface SeedingRunnerControls {
  mode: "SEED_POST" | "REVIEW_WAITING";
  title: string;
  currentIndex: number;
  total: number;
  savedCount: number;
  publishedCount: number;
  waitingCount: number;
  rejectedCount: number;
  skippedCount: number;
  isCompleted: boolean;
  stickyAccount: string;
  stickyPicId: string;
  onPrev: () => void;
  onSkip: () => void;
  onSavedAdvance: (meta: {
    status: GroupDispatchStatusValue;
    accountUsed: string;
    picId: string;
  }) => void;
  onRestartSkipped?: () => void;
  onFinish: () => void;
}

interface GroupMatrixCellDrawerProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  group: CommunityGroupItem | null;
  column: MatrixPostColumn | null;
  dispatch: GroupDispatchItem | null;
  cellComments: GroupCommentLogItem[];
  commentTemplates?: string[];
  users: SimpleUser[];
  currentUserId: string;
  recentAccounts?: string[];
  runner?: SeedingRunnerControls | null;
  remainingInColumnCount?: number;
  onStartRunnerFromCell?: () => void;
  onBundleChange: (bundle: GroupSeedingBundle) => void;
  onOpenPostEditor?: (taskId: string) => void;
}

function buildSafeDownloadFileName(label: string, idx: number, mime = "image/png"): string {
  const base = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const ext =
    mime.includes("jpeg") || mime.includes("jpg")
      ? "jpg"
      : mime.includes("webp")
        ? "webp"
        : mime.includes("gif")
          ? "gif"
          : "png";
  return `${base || `anh-seeding-${idx + 1}`}.${ext}`;
}

async function renderUrlToPngBlob(url: string): Promise<Blob> {
  // Ưu tiên fetch trực tiếp (hoạt động siêu nhanh cho /api/assets/... và ảnh CORS)
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  if (blob.type === "image/png") return blob;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width || 1080;
    canvas.height = img.naturalHeight || img.height || 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error("PNG encode failed"));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function GroupMatrixCellDrawer({
  open,
  onClose,
  projectId,
  group,
  column,
  dispatch,
  cellComments,
  commentTemplates = [],
  users,
  currentUserId,
  recentAccounts = [],
  runner = null,
  remainingInColumnCount = 0,
  onStartRunnerFromCell,
  onBundleChange,
  onOpenPostEditor,
}: GroupMatrixCellDrawerProps) {
  const { showToast } = useToast();

  const initialCustomizeText =
    dispatch?.customContent?.trim()
      ? dispatch.customContent
      : column?.caption || "";

  const [status, setStatus] = useState<GroupDispatchStatusValue>(
    dispatch?.status ?? "PENDING"
  );
  const [publishedUrl, setPublishedUrl] = useState(dispatch?.publishedUrl || "");
  const [proofImageUrl, setProofImageUrl] = useState(
    dispatch?.proofImageUrl || ""
  );
  const [accountUsed, setAccountUsed] = useState(
    dispatch?.accountUsed || runner?.stickyAccount || ""
  );
  const [customContent, setCustomContent] = useState(initialCustomizeText);
  const [note, setNote] = useState(dispatch?.note || "");
  const [picId, setPicId] = useState(
    dispatch?.picId || runner?.stickyPicId || group?.picId || currentUserId
  );
  const [savingCell, setSavingCell] = useState(false);
  const [deletingCell, setDeletingCell] = useState(false);
  const [savingHealth, setSavingHealth] = useState(false);
  const [savingRule, setSavingRule] = useState(false);

  // Mục 2: Xem phóng to ảnh & trạng thái copy/tải ảnh
  const [lightboxImg, setLightboxImg] = useState<{
    url: string;
    label: string;
  } | null>(null);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  // Mục 5A: Đổi mở bài chống spam (AI / mẫu nhanh)
  const [spinBarOpen, setSpinBarOpen] = useState(false);
  const [spinningTone, setSpinningTone] = useState<SeedingOpenerTone | null>(
    null
  );
  const [spinCounter, setSpinCounter] = useState(0);

  // Mục 5B: Kịch bản Comment mồi 1 chạm
  const [cmtCount, setCmtCount] = useState("5");
  const [cmtContent, setCmtContent] = useState("");
  const [savingCmt, setSavingCmt] = useState(false);
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [templateDraft, setTemplateDraft] = useState("");
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [copiedTemplateIndices, setCopiedTemplateIndices] = useState<number[]>(
    []
  );

  const cellKey =
    open && group && column && !runner?.isCompleted
      ? `${group.id}:${column.key}:${dispatch?.id ?? "new"}:${dispatch?.updatedAt ?? ""}:${column.caption ?? ""}:${runner ? `r${runner.currentIndex}` : "single"}`
      : "";
  const [prevCellKey, setPrevCellKey] = useState("");
  if (cellKey && prevCellKey !== cellKey) {
    setPrevCellKey(cellKey);
    setStatus(dispatch?.status ?? "PENDING");
    setPublishedUrl(dispatch?.publishedUrl || "");
    setProofImageUrl(dispatch?.proofImageUrl || "");
    setAccountUsed(dispatch?.accountUsed || runner?.stickyAccount || "");
    setCustomContent(
      dispatch?.customContent?.trim()
        ? dispatch.customContent
        : column?.caption || ""
    );
    setNote(dispatch?.note || "");
    setPicId(
      dispatch?.picId || runner?.stickyPicId || group?.picId || currentUserId
    );
    setCmtCount("5");
    setCmtContent("");
    setCopiedTemplateIndices([]);
    setSpinBarOpen(false);
    setLightboxImg(null);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxImg) {
          setLightboxImg(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lightboxImg, onClose]);

  const { imageDeliverables, otherDeliverables } = useMemo(() => {
    const imgs: Array<GroupDispatchDeliverable & { previewUrl: string }> = [];
    const others: GroupDispatchDeliverable[] = [];
    for (const a of column?.deliverables ?? []) {
      const previewUrl = extractAssetPreviewImageUrl(a.url);
      if (previewUrl) {
        imgs.push({ ...a, previewUrl });
      } else {
        others.push(a);
      }
    }
    return { imageDeliverables: imgs, otherDeliverables: others };
  }, [column]);

  const externalLinksInPost = useMemo(
    () => extractExternalLinksFromText(customContent),
    [customContent]
  );

  if (!open || typeof document === "undefined") {
    return null;
  }

  // Màn hình tổng kết khi hoàn thành phiên Chạy Seeding liên tục
  if (runner?.isCompleted) {
    return createPortal(
      <div
        data-testid="runner-completed-screen"
        className="fixed inset-0 z-[130] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) runner.onFinish();
        }}
      >
        <div className="w-full max-w-lg bg-white rounded-[28px] shadow-2xl border border-teal-100 overflow-hidden">
          <div className="px-6 py-5 bg-gradient-to-r from-[#ECFDF5] via-[#F0FDFA] to-[#EFF6FF] border-b border-teal-100 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-sm shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-lg font-black text-slate-900">
                  {runner.mode === "REVIEW_WAITING"
                    ? "Đã soát xong hàng chờ duyệt!"
                    : "Hoàn thành phiên chạy seeding!"}
                </h3>
                <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">
                  {runner.title}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={runner.onFinish}
              aria-label="Đóng"
              className="w-8 h-8 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div
                  data-testid="runner-summary-published"
                  className="text-2xl font-black text-emerald-700 tabular-nums"
                >
                  {runner.publishedCount}
                </div>
                <div className="text-[11px] font-bold text-emerald-800 mt-0.5">
                  Đã lên bài
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div
                  data-testid="runner-summary-waiting"
                  className="text-2xl font-black text-amber-700 tabular-nums"
                >
                  {runner.waitingCount}
                </div>
                <div className="text-[11px] font-bold text-amber-800 mt-0.5">
                  Chờ duyệt
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <div
                  data-testid="runner-summary-skipped"
                  className="text-2xl font-black text-slate-700 tabular-nums"
                >
                  {runner.skippedCount}
                </div>
                <div className="text-[11px] font-bold text-slate-600 mt-0.5">
                  Bỏ qua
                </div>
              </div>
            </div>

            {runner.rejectedCount > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 text-center">
                Có {runner.rejectedCount} bài đánh dấu Bị xóa / Từ chối trong phiên này.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {runner.skippedCount > 0 && runner.onRestartSkipped && (
                <button
                  type="button"
                  data-testid="runner-retry-skipped-btn"
                  onClick={runner.onRestartSkipped}
                  className="rounded-2xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Chạy lại {runner.skippedCount} group đã bỏ qua
                </button>
              )}
              <button
                type="button"
                data-testid="runner-finish-btn"
                onClick={runner.onFinish}
                className="clay-btn-ocean rounded-2xl px-5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Xong &amp; Về bảng Ma trận
              </button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  if (!group || !column) {
    return null;
  }

  const typeMeta = GROUP_TYPE_META[group.groupType];
  const healthMeta = GROUP_HEALTH_META[group.healthStatus];
  const ruleMeta = GROUP_RULE_META[group.postingRule];
  const recency = formatGroupPostRecency(group.lastPostedAt, getVnDateString());
  const showTodaySpamWarning =
    recency.level === "TODAY" &&
    dispatch?.status !== "PUBLISHED" &&
    dispatch?.status !== "WAITING_APPROVAL";

  const originalCaption = column.caption || "";
  const isCustomized =
    Boolean(customContent.trim()) &&
    customContent.trim() !== originalCaption.trim();

  const effectiveCopyText =
    customContent.trim() || originalCaption.trim() || column.title;
  const totalCellComments = cellComments.reduce(
    (sum, c) => sum + c.commentCount,
    0
  );

  const isLastRunnerStep = Boolean(
    runner && runner.currentIndex >= runner.total - 1
  );
  const runnerProgressPct = runner
    ? Math.min(
        100,
        Math.round(((runner.currentIndex + 1) / Math.max(1, runner.total)) * 100)
      )
    : 0;

  async function handleCopyAndOpen() {
    if (!group) return;
    try {
      await navigator.clipboard.writeText(effectiveCopyText);
      showToast(
        group.url
          ? `Đã copy bài & mở "${group.name}"!`
          : `Đã copy nội dung bài!`
      );
    } catch {
      showToast("Đã mở Group.", "info");
    }
    if (group.url) {
      window.open(group.url, "_blank", "noopener,noreferrer");
    }
  }

  async function handleCopyImageAsset(
    asset: GroupDispatchDeliverable & { previewUrl: string }
  ) {
    setBusyImageId(`copy:${asset.id}`);
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof ClipboardItem !== "undefined"
      ) {
        const pngBlob = await renderUrlToPngBlob(asset.previewUrl);
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": pngBlob }),
        ]);
        showToast("Đã copy ảnh — sang FB/Zalo bấm Ctrl+V dán ngay!");
        return;
      }
      throw new Error("ClipboardItem unavailable");
    } catch {
      try {
        await navigator.clipboard.writeText(asset.url);
        showToast(
          "Ảnh ngoài chặn copy trực tiếp — đã copy link ảnh, hoặc bấm Tải để lưu máy!",
          "info"
        );
      } catch {
        showToast("Không copy được ảnh này — hãy bấm nút Tải về máy.", "error");
      }
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleDownloadImageAsset(
    asset: GroupDispatchDeliverable & { previewUrl: string },
    idx: number
  ) {
    setBusyImageId(`dl:${asset.id}`);
    try {
      const res = await fetch(asset.previewUrl, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = buildSafeDownloadFileName(asset.label, idx, blob.type);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
      showToast(`Đang tải "${asset.label || `Ảnh ${idx + 1}`}"...`);
    } catch {
      window.open(asset.url, "_blank", "noopener,noreferrer");
      showToast("Đã mở ảnh ở tab mới để lưu về máy.", "info");
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleDownloadAllImages() {
    if (imageDeliverables.length === 0) return;
    setDownloadingAll(true);
    try {
      for (let i = 0; i < imageDeliverables.length; i += 1) {
        await handleDownloadImageAsset(imageDeliverables[i], i);
        if (i < imageDeliverables.length - 1) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    } finally {
      setDownloadingAll(false);
    }
  }

  async function handleSpinOpener(tone: SeedingOpenerTone) {
    if (!group || !column) return;
    const baseText = (
      originalCaption.trim() ||
      customContent.trim() ||
      column.title
    ).trim();
    if (!baseText) {
      showToast("Chưa có nội dung bài gốc để đổi mở bài.", "error");
      return;
    }
    setSpinningTone(tone);
    const nextIdx = spinCounter;
    setSpinCounter((n) => n + 1);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/group-dispatches/spin-opener`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: baseText,
            tone,
            groupName: group.name,
            groupRuleNote: group.ruleNote,
            variantIndex: nextIdx,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.text) {
        showToast(data.error || "Không tạo được biến thể mở bài.", "error");
        return;
      }
      setCustomContent(data.text);
      const toneMeta = SEEDING_OPENER_TONES.find((t) => t.id === tone);
      showToast(
        data.engine === "GEMINI"
          ? `✨ AI đã đổi mở bài kiểu "${toneMeta?.shortLabel || tone}"!`
          : `✨ Đã đổi mở bài kiểu "${toneMeta?.shortLabel || tone}" chống spam!`
      );
    } catch {
      showToast("Lỗi kết nối khi đổi mở bài.", "error");
    } finally {
      setSpinningTone(null);
    }
  }

  function handleMoveLinksToComment() {
    const { cleanedText, extractedLinks } =
      stripExternalLinksForComment(customContent);
    if (extractedLinks.length === 0) return;
    setCustomContent(cleanedText);
    const linkBlock = extractedLinks.join("\n");
    setCmtContent((prev) => {
      const cleanPrev = prev.trim();
      if (!cleanPrev) return `Link chi tiết cho anh em cần nhé:\n${linkBlock}`;
      if (cleanPrev.includes(extractedLinks[0])) return cleanPrev;
      return `${cleanPrev}\n${linkBlock}`;
    });
    showToast(
      `Đã tách ${extractedLinks.length} link khỏi bài & đưa xuống ô Comment Seeding!`
    );
  }

  async function handleSaveCommentTemplates(nextList: string[]) {
    if (!column) return;
    setSavingTemplates(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "SAVE_COMMENT_TEMPLATES",
          columnKey: column.key,
          templates: nextList,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được kịch bản comment mẫu.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setTemplateEditorOpen(false);
      showToast(`Đã lưu ${nextList.length} câu comment mẫu cho bài viết này!`);
    } finally {
      setSavingTemplates(false);
    }
  }

  async function handleCopyCommentTemplate(text: string, idx: number) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard fallback
    }
    const nextCopied = copiedTemplateIndices.includes(idx)
      ? copiedTemplateIndices
      : [...copiedTemplateIndices, idx];
    setCopiedTemplateIndices(nextCopied);
    setCmtContent((prev) => {
      const cleanPrev = prev.trim();
      if (!cleanPrev) return text;
      if (cleanPrev.includes(text)) return cleanPrev;
      return `${cleanPrev}\n${text}`;
    });
    setCmtCount(String(Math.max(1, nextCopied.length)));
    showToast("Đã copy câu comment & điền sẵn vào ô ghi nhận!");
  }

  async function handleQuickRuleChange(nextRule: CommunityGroupRuleValue) {
    if (!group) return;
    setSavingRule(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: group.id, postingRule: nextRule }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đổi được quy chế đăng.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast(
        `Đã chuyển "${group.name}" → ${GROUP_RULE_META[nextRule].shortLabel}`
      );
    } finally {
      setSavingRule(false);
    }
  }

  async function handleQuickHealthChange(nextHealth: CommunityGroupHealthValue) {
    if (!group) return;
    setSavingHealth(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/groups`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: group.id, healthStatus: nextHealth }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không đổi được tình trạng group.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast(
        `Đã đổi tình trạng "${group.name}" → ${GROUP_HEALTH_META[nextHealth].label}`
      );
    } finally {
      setSavingHealth(false);
    }
  }

  async function saveCellWithStatus(
    overrideStatus?: GroupDispatchStatusValue,
    advanceRunner = false
  ) {
    if (!group || !column) return;
    setSavingCell(true);
    try {
      const targetStatus: GroupDispatchStatusValue =
        overrideStatus ??
        (publishedUrl.trim() && status === "PENDING" ? "PUBLISHED" : status);
      const normalizedDraft = customContent.trim();
      const normalizedOrig = originalCaption.trim();
      const savedCustomContent =
        !normalizedDraft ||
        (normalizedOrig && normalizedDraft === normalizedOrig)
          ? null
          : customContent;

      const trimmedAccount = accountUsed.trim();
      const resolvedPicId = picId || currentUserId;

      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "UPSERT_CELL",
          groupId: group.id,
          taskId: column.taskId,
          customTitle: column.taskId ? null : column.customTitle || column.title,
          status: targetStatus,
          publishedUrl: publishedUrl.trim() || null,
          proofImageUrl: proofImageUrl.trim() || null,
          accountUsed: trimmedAccount || null,
          customContent: savedCustomContent,
          note: note.trim() || null,
          picId: resolvedPicId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được dữ liệu ô này.", "error");
        return;
      }
      onBundleChange(data.bundle);

      if (runner && advanceRunner) {
        showToast(
          `${group.name} → ${DISPATCH_STATUS_META[targetStatus].shortLabel}!`
        );
        runner.onSavedAdvance({
          status: targetStatus,
          accountUsed: trimmedAccount,
          picId: resolvedPicId,
        });
      } else {
        showToast(`Đã lưu ô "${group.name}" × "${column.title}"!`);
        onClose();
      }
    } finally {
      setSavingCell(false);
    }
  }

  async function handleSaveCell(e: React.FormEvent) {
    e.preventDefault();
    if (runner) {
      const nextStatus: GroupDispatchStatusValue =
        publishedUrl.trim()
          ? "PUBLISHED"
          : status === "PENDING"
            ? group?.postingRule === "APPROVAL_REQUIRED"
              ? "WAITING_APPROVAL"
              : "PUBLISHED"
            : status;
      await saveCellWithStatus(nextStatus, true);
      return;
    }
    await saveCellWithStatus(undefined, false);
  }

  async function handleClearCell() {
    if (!dispatch) return;
    setDeletingCell(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dispatchIds: [dispatch.id] }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không xóa được dữ liệu ô.", "error");
        return;
      }
      onBundleChange(data.bundle);
      showToast("Đã đặt lại ô về trạng thái trống.");
      if (!runner) onClose();
    } finally {
      setDeletingCell(false);
    }
  }

  async function handleAddCellComment(e: React.FormEvent) {
    e.preventDefault();
    if (!group || !column) return;
    setSavingCmt(true);
    try {
      const count = Math.max(1, Number(cmtCount) || 1);
      const res = await fetch(`/api/projects/${projectId}/group-dispatches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "COMMENT_LOG",
          groupIds: [group.id],
          taskId: column.taskId,
          commentCount: count,
          targetPostUrl: null,
          accountUsed: accountUsed.trim() || null,
          note: cmtContent.trim() || null,
          loggedDate: getVnDateString(),
          picId: picId || currentUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không ghi nhận được cmt seeding.", "error");
        return;
      }
      onBundleChange(data.bundle);
      setCmtContent("");
      setCopiedTemplateIndices([]);
      showToast(`Đã ghi nhận +${count} comment seeding!`);
    } finally {
      setSavingCmt(false);
    }
  }

  return createPortal(
    <div
      data-testid="matrix-cell-drawer"
      className="fixed inset-0 z-[130] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-white rounded-[28px] shadow-2xl border border-blue-100 flex flex-col overflow-hidden">
        {/* Thanh tiến độ Chế độ Chạy Seeding liên tục */}
        {runner && (
          <div
            data-testid="seeding-runner-bar"
            className={`relative px-5 py-2.5 text-white shrink-0 ${
              runner.mode === "REVIEW_WAITING"
                ? "bg-gradient-to-r from-amber-600 to-orange-500"
                : "bg-gradient-to-r from-[#0F766E] to-[#0284C7]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-black tracking-wide uppercase">
                  {runner.mode === "REVIEW_WAITING" ? (
                    <Clock className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  {runner.mode === "REVIEW_WAITING"
                    ? "Soát chờ duyệt"
                    : "Chạy seeding liên tục"}
                </span>
                <span
                  data-testid="runner-progress-label"
                  className="font-black text-sm tabular-nums"
                >
                  Group {runner.currentIndex + 1} / {runner.total}
                </span>
                <span className="hidden sm:inline text-white/80 font-semibold text-[11px]">
                  • Đã lưu {runner.savedCount}
                  {runner.skippedCount > 0
                    ? ` · Bỏ qua ${runner.skippedCount}`
                    : ""}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="runner-prev-btn"
                  disabled={runner.currentIndex === 0 || savingCell}
                  onClick={runner.onPrev}
                  className="rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Trước
                </button>
                <button
                  type="button"
                  data-testid="runner-skip-btn"
                  disabled={savingCell}
                  onClick={runner.onSkip}
                  className="rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                >
                  Bỏ qua
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/15">
              <div
                className="h-full bg-white/85 transition-all duration-300"
                style={{ width: `${runnerProgressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Header: Group × Bài viết */}
        <div className="px-6 py-4 border-b border-blue-100/80 bg-gradient-to-r from-[#F3FAFF] via-[#FFFDF7] to-[#ECFEFF] space-y-2 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${typeMeta.badgeClass}`}
                >
                  <PlatformLogo platform={typeMeta.platformIcon} size="xs" />
                  {typeMeta.shortLabel}
                </span>
                <div className={savingHealth ? "opacity-50 pointer-events-none" : ""}>
                  <FilterSelectDropdown
                    value={group.healthStatus}
                    onChange={(v) =>
                      void handleQuickHealthChange(
                        v as CommunityGroupHealthValue
                      )
                    }
                    ariaLabel="Tình trạng group"
                    compact
                    wrapperClassName="w-auto inline-block"
                    leadingIcon={
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${healthMeta.dotClass}`}
                      />
                    }
                    buttonClassName={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${healthMeta.badgeClass}`}
                    options={[
                      { value: "HEALTHY", label: "Hoạt động tốt" },
                      { value: "WATCH", label: "Duyệt khó" },
                      { value: "RESTRICTED", label: "Bị chặn / Khóa" },
                      { value: "PAUSED", label: "Tạm dừng" },
                    ]}
                  />
                </div>
                <div className={savingRule ? "opacity-50 pointer-events-none" : ""}>
                  <FilterSelectDropdown
                    value={group.postingRule}
                    onChange={(v) =>
                      void handleQuickRuleChange(v as CommunityGroupRuleValue)
                    }
                    ariaLabel="Quy chế đăng bài của group"
                    compact
                    wrapperClassName="w-auto inline-block"
                    buttonClassName={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${ruleMeta.badgeClass}`}
                    options={[
                      { value: "OPEN", label: "⚡ Đăng luôn" },
                      { value: "APPROVAL_REQUIRED", label: "⏳ Chờ duyệt" },
                      { value: "COMMENT_ONLY", label: "💬 Chỉ đi cmt" },
                      { value: "ADMIN_ONLY", label: "🔒 Chỉ Admin" },
                    ]}
                  />
                </div>
                <span
                  data-testid="drawer-group-recency"
                  title={recency.tooltip}
                  className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold inline-flex items-center gap-1 ${recency.badgeClass}`}
                >
                  {recency.level === "TODAY" && (
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                  )}
                  Lần cuối: {recency.label}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3
                    data-testid="drawer-group-name"
                    className="font-display text-lg font-black text-slate-900 truncate"
                  >
                    {group.name}
                  </h3>
                  {group.url && (
                    <a
                      href={group.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 shrink-0"
                      title="Mở Group"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <span className="text-slate-300 hidden sm:inline">•</span>

                <div className="text-xs font-bold text-teal-800 flex items-center gap-1.5 min-w-0">
                  <span className="text-slate-400 font-semibold">Bài viết:</span>
                  {column.code && (
                    <span className="font-mono text-[11px] bg-white border border-teal-200 px-1.5 py-0.5 rounded-md">
                      {column.code}
                    </span>
                  )}
                  <span className="truncate max-w-[260px]">{column.title}</span>
                  {column.sourceLabel && (
                    <span
                      className="rounded-full bg-teal-50 border border-teal-200 text-teal-800 px-2 py-0.5 text-[10px] font-bold shrink-0"
                      title={`Chuyển tiếp từ: ${column.sourceLabel}`}
                    >
                      ↪ {column.sourceLabel}
                    </span>
                  )}
                  {column.taskId && onOpenPostEditor && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPostEditor(column.taskId!);
                      }}
                      className="text-[11px] text-blue-600 hover:underline shrink-0 cursor-pointer"
                    >
                      Sửa bài gốc
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!runner && onStartRunnerFromCell && remainingInColumnCount > 1 && (
                <button
                  type="button"
                  data-testid="drawer-switch-to-runner-btn"
                  onClick={onStartRunnerFromCell}
                  title="Bật chế độ Chạy seeding liên tục qua các group chưa đăng bài này"
                  className="rounded-2xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 px-3 py-2 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Chạy liên tục ({remainingInColumnCount})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="w-9 h-9 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            {group.ruleNote && (
              <div className="rounded-xl bg-amber-50/90 border border-amber-200/80 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
                Lưu ý luật group: {group.ruleNote}
              </div>
            )}
            {showTodaySpamWarning && recency.warnText && (
              <div
                data-testid="drawer-today-spam-warning"
                className="rounded-xl bg-orange-50 border border-orange-200 px-3 py-1.5 text-[11px] font-bold text-orange-900 flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                <span>{recency.warnText}</span>
              </div>
            )}
          </div>
        </div>

        {/* Body — 2 cột rộng rãi giữa màn hình */}
        <div className="flex-1 overflow-y-auto p-6 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* CỘT TRÁI (7/12): Customize + Đổi mở bài chống spam + Ảnh Thumbnail 1 chạm */}
            <div className="lg:col-span-7 flex flex-col space-y-3">
              <div className="rounded-2xl border border-teal-200/80 bg-teal-50/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm text-slate-900 inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-teal-600" />
                      Customize
                    </span>
                    {isCustomized ? (
                      <span className="rounded-full bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 text-[10px] font-extrabold">
                        Đã chỉnh riêng
                      </span>
                    ) : (
                      <span className="rounded-full bg-white text-slate-500 border border-slate-200 px-2 py-0.5 text-[10px] font-bold">
                        Đang dùng bài gốc
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isCustomized && originalCaption.trim() && (
                      <button
                        type="button"
                        onClick={() => setCustomContent(originalCaption)}
                        title="Khôi phục lại nguyên văn bài gốc"
                        className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Về gốc
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="drawer-spin-opener-btn"
                      onClick={() => setSpinBarOpen((v) => !v)}
                      title="Đổi nhanh mở bài & câu kết để tránh Facebook đánh dấu spam khi rải nhiều group"
                      className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                        spinBarOpen
                          ? "bg-violet-600 border-violet-600 text-white shadow-xs"
                          : "bg-white hover:bg-violet-50 border-violet-200 text-violet-800"
                      }`}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Đổi mở bài
                    </button>

                    <button
                      type="button"
                      data-testid="drawer-copy-open-btn"
                      onClick={() => void handleCopyAndOpen()}
                      className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy bài{group.url ? " & Mở Group" : ""}
                    </button>
                  </div>
                </div>

                {/* Thanh chọn giọng mở bài chống spam (1 chạm) */}
                {spinBarOpen && (
                  <div
                    data-testid="drawer-spin-tone-bar"
                    className="rounded-xl border border-violet-200 bg-white/95 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-violet-900">
                      <span>
                        Chọn giọng mở bài chống trùng lặp (bấm lại để ra phiên bản mới):
                      </span>
                      {spinningTone && (
                        <span className="inline-flex items-center gap-1 text-violet-600">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Đang viết...
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SEEDING_OPENER_TONES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          data-testid={`drawer-spin-tone-${t.id}`}
                          disabled={spinningTone !== null}
                          onClick={() => void handleSpinOpener(t.id)}
                          title={t.hint}
                          className="rounded-xl border border-violet-200 bg-violet-50/70 hover:bg-violet-100 text-violet-900 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 transition"
                        >
                          <span>{t.emoji}</span>
                          <span>{t.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <textarea
                  rows={9}
                  data-testid="drawer-custom-content-input"
                  value={customContent}
                  onChange={(e) => setCustomContent(e.target.value)}
                  placeholder="Nội dung bài đăng cho group này (tự động lấy đầy đủ bài gốc — sửa trực tiếp mở bài/đoạn văn tại đây nếu cần)..."
                  className="w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-[13px] leading-relaxed text-slate-800 focus:border-teal-500 focus:outline-none resize-y min-h-[175px]"
                />

                {/* Cảnh báo link ngoài + nút 1 chạm tách link xuống comment đầu tiên */}
                {group.groupType !== "ZALO" && externalLinksInPost.length > 0 && (
                  <div
                    data-testid="drawer-external-link-warning"
                    className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="font-bold text-amber-900 inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      Bài có {externalLinksInPost.length} link ngoài — dễ bị Admin chặn duyệt
                    </span>
                    <button
                      type="button"
                      data-testid="drawer-move-link-to-cmt-btn"
                      onClick={handleMoveLinksToComment}
                      className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Scissors className="w-3 h-3" />
                      Tách link xuống Comment
                    </button>
                  </div>
                )}

                {/* Mục 2: Xem Thumbnail + Copy ảnh / Tải ảnh 1 chạm */}
                <div className="pt-1 space-y-2" data-testid="drawer-deliverables-section">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5 text-teal-600" />
                      Ấn phẩm / Ảnh đính kèm ({column.deliverables.length})
                    </div>
                    {imageDeliverables.length > 1 && (
                      <button
                        type="button"
                        data-testid="drawer-download-all-imgs-btn"
                        disabled={downloadingAll}
                        onClick={() => void handleDownloadAllImages()}
                        className="rounded-lg bg-white hover:bg-blue-50 border border-blue-200 text-blue-700 px-2 py-0.5 text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3 h-3" />
                        {downloadingAll
                          ? "Đang tải..."
                          : `Tải tất cả (${imageDeliverables.length})`}
                      </button>
                    )}
                  </div>

                  {imageDeliverables.length > 0 && (
                    <div className="flex flex-wrap gap-2.5">
                      {imageDeliverables.map((a, idx) => {
                        const isCopying = busyImageId === `copy:${a.id}`;
                        const isDownloading = busyImageId === `dl:${a.id}`;
                        return (
                          <div
                            key={a.id}
                            data-testid={`drawer-img-card-${idx}`}
                            className="w-[126px] rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs flex flex-col"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImg({
                                  url: a.previewUrl,
                                  label: a.label || `Ảnh ${idx + 1}`,
                                })
                              }
                              title={`Bấm phóng to: ${a.label}`}
                              className="relative h-20 w-full bg-slate-100 overflow-hidden cursor-pointer group"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={a.previewUrl}
                                alt={a.label || `Ảnh ${idx + 1}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition"
                              />
                              <span className="absolute bottom-1 left-1 rounded-md bg-slate-900/65 text-white px-1.5 py-0.5 text-[9px] font-bold max-w-[112px] truncate">
                                {a.label || `Ảnh ${idx + 1}`}
                              </span>
                            </button>
                            <div className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100">
                              <button
                                type="button"
                                data-testid={`drawer-copy-img-${idx}`}
                                disabled={isCopying}
                                onClick={() => void handleCopyImageAsset(a)}
                                title="Copy ảnh để Ctrl+V dán thẳng vào Facebook / Zalo"
                                className="py-1.5 text-[10px] font-extrabold text-teal-700 hover:bg-teal-50 inline-flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-50"
                              >
                                <Copy className="w-2.5 h-2.5" />
                                {isCopying ? "..." : "Copy"}
                              </button>
                              <button
                                type="button"
                                data-testid={`drawer-download-img-${idx}`}
                                disabled={isDownloading}
                                onClick={() =>
                                  void handleDownloadImageAsset(a, idx)
                                }
                                title="Tải ảnh về máy"
                                className="py-1.5 text-[10px] font-extrabold text-blue-700 hover:bg-blue-50 inline-flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-2.5 h-2.5" />
                                {isDownloading ? "..." : "Tải"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {otherDeliverables.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {otherDeliverables.map((a) => (
                        <a
                          key={a.id}
                          href={a.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-blue-800 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="max-w-[200px] truncate">{a.label}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {column.deliverables.length === 0 && (
                    <div className="text-[11px] text-slate-400 italic">
                      Chưa có ảnh/ấn phẩm đính kèm ở bài gốc.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* CỘT PHẢI (5/12): Trạng thái, Link bài, Nick/PIC/Ghi chú & Comment Seeding + Kịch bản mẫu */}
            <div className="lg:col-span-5 space-y-5">
              <form
                id="matrix-cell-form"
                onSubmit={handleSaveCell}
                className="space-y-3.5"
              >
                {/* 4 nút chọn Trạng thái 1 chạm */}
                <div>
                  <label className="block font-extrabold text-slate-800 mb-1.5">
                    Trạng thái bài đăng tại group này
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        "PENDING",
                        "WAITING_APPROVAL",
                        "PUBLISHED",
                        "REJECTED",
                      ] as const
                    ).map((st) => {
                      const meta = DISPATCH_STATUS_META[st];
                      const active = status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          data-testid={`drawer-status-${st}`}
                          onClick={() => setStatus(st)}
                          className={`rounded-2xl border px-3 py-2 text-left font-extrabold inline-flex items-center justify-between gap-2 cursor-pointer transition ${
                            active
                              ? `${meta.badgeClass} ring-2 ring-teal-400 shadow-xs`
                              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full ${meta.dotClass}`}
                            />
                            {meta.label}
                          </span>
                          {active && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Link bài đã đăng */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Link bài đã đăng{" "}
                    <span className="text-slate-400 font-normal">
                      {runner
                        ? "(dán link + Enter để lưu & nhảy group tiếp)"
                        : "(dán link tự chuyển Đã lên bài)"}
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        data-testid="drawer-published-url-input"
                        value={publishedUrl}
                        onChange={(e) => setPublishedUrl(e.target.value)}
                        placeholder={
                          group.groupType === "ZALO"
                            ? "Link nhóm / bài hoặc để trống..."
                            : "https://facebook.com/groups/.../posts/..."
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-white pl-8 pr-3 py-2 focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                    {publishedUrl.trim() && (
                      <a
                        href={
                          /^https?:\/\//i.test(publishedUrl.trim())
                            ? publishedUrl.trim()
                            : `https://${publishedUrl.trim()}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 shrink-0"
                        title="Mở link bài"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nick / Tài khoản đăng
                    </label>
                    <input
                      type="text"
                      data-testid="drawer-account-input"
                      value={accountUsed}
                      onChange={(e) => setAccountUsed(e.target.value)}
                      placeholder="VD: Nick Lan 01..."
                      className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      PIC thực hiện
                    </label>
                    <FilterSelectDropdown
                      value={picId}
                      onChange={setPicId}
                      ariaLabel="PIC thực hiện"
                      buttonClassName="w-full justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                      options={[
                        { value: "", label: "Chưa gắn PIC" },
                        ...users.map((u) => ({ value: u.id, label: u.name })),
                      ]}
                    />
                  </div>
                </div>

                {/* Gợi ý chọn nhanh Nick hay dùng (1 chạm khỏi gõ lại) */}
                {recentAccounts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 -mt-1.5">
                    <span className="text-[10.5px] font-semibold text-slate-400 mr-0.5">
                      Nick gần đây:
                    </span>
                    {recentAccounts.map((acc) => {
                      const isCur =
                        accountUsed.trim().toLowerCase() === acc.toLowerCase();
                      return (
                        <button
                          key={acc}
                          type="button"
                          onClick={() => setAccountUsed(acc)}
                          className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition cursor-pointer ${
                            isCur
                              ? "bg-teal-600 border-teal-600 text-white"
                              : "bg-slate-50 hover:bg-teal-50 border-slate-200 text-slate-600 hover:text-teal-800"
                          }`}
                        >
                          {acc}
                        </button>
                      );
                    })}
                  </div>
                )}

                {group.groupType === "ZALO" && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Link ảnh chụp xác nhận đã đăng Zalo (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={proofImageUrl}
                      onChange={(e) => setProofImageUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Ghi chú kết quả / tương tác
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="VD: Có 5 cmt hỏi giá, 2 inbox..."
                    className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </form>

              {/* Comment Seeding — 2 ô gọn + Kịch bản comment mồi copy 1 chạm */}
              {group.groupType !== "ZALO" && (
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-violet-900 inline-flex items-center gap-1.5">
                      <MessageSquarePlus className="w-4 h-4 text-violet-600" />
                      Comment Seeding
                    </span>
                    <div className="flex items-center gap-1.5">
                      {totalCellComments > 0 && (
                        <span className="rounded-full bg-violet-100 text-violet-800 border border-violet-200 px-2 py-0.5 text-[10.5px] font-black">
                          Tổng +{totalCellComments} cmt
                        </span>
                      )}
                      <button
                        type="button"
                        data-testid="drawer-cmt-template-toggle"
                        onClick={() => {
                          setTemplateDraft(commentTemplates.join("\n"));
                          setTemplateEditorOpen((v) => !v);
                        }}
                        className="rounded-full border border-violet-200 bg-white hover:bg-violet-50 text-violet-700 px-2 py-0.5 text-[10.5px] font-extrabold inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        {commentTemplates.length > 0
                          ? `Sửa mẫu (${commentTemplates.length})`
                          : "Thêm kịch bản mẫu"}
                      </button>
                    </div>
                  </div>

                  {/* Trình nhập nhanh kịch bản comment mẫu dùng chung cho toàn bộ Group đăng bài này */}
                  {templateEditorOpen && (
                    <div
                      data-testid="drawer-cmt-template-editor"
                      className="rounded-2xl border border-violet-200 bg-white p-3 space-y-2 shadow-xs"
                    >
                      <div className="text-[11px] font-bold text-violet-900">
                        Kịch bản comment mồi cho bài này (mỗi dòng = 1 câu để copy 1 chạm):
                      </div>
                      <textarea
                        rows={4}
                        data-testid="drawer-cmt-template-textarea"
                        value={templateDraft}
                        onChange={(e) => setTemplateDraft(e.target.value)}
                        placeholder={
                          "Chấm hóng ạ, bên mình cũng đang cần tìm hiểu cái này!\nIb em xin thêm chi tiết với bác ơi\nCảm ơn chia sẻ có tâm quá ạ"
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-2.5 py-2 text-[11.5px] leading-relaxed focus:border-violet-500 focus:outline-none resize-y"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTemplateEditorOpen(false)}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          data-testid="drawer-cmt-template-save"
                          disabled={savingTemplates}
                          onClick={() => {
                            const lines = templateDraft
                              .split(/\r?\n/)
                              .map((l) => l.trim())
                              .filter(Boolean);
                            void handleSaveCommentTemplates(lines);
                          }}
                          className="rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-3 py-1 text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {savingTemplates ? "Đang lưu..." : "Lưu kịch bản"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Danh sách kịch bản comment mẫu bấm Copy 1 chạm */}
                  {commentTemplates.length > 0 && !templateEditorOpen && (
                    <div
                      data-testid="drawer-cmt-templates-list"
                      className="rounded-2xl border border-violet-200/80 bg-white p-2.5 space-y-1.5"
                    >
                      <div className="text-[10.5px] font-extrabold text-violet-800 uppercase tracking-wide">
                        Kịch bản cmt mẫu ({commentTemplates.length}) — bấm Copy để rải nhanh:
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                        {commentTemplates.map((tpl, idx) => {
                          const isCopied = copiedTemplateIndices.includes(idx);
                          return (
                            <div
                              key={`${idx}-${tpl.slice(0, 16)}`}
                              className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] transition ${
                                isCopied
                                  ? "bg-emerald-50/70 border-emerald-200"
                                  : "bg-slate-50/70 border-slate-200/70"
                              }`}
                            >
                              <span className="text-slate-700 leading-snug line-clamp-2 flex-1">
                                {tpl}
                              </span>
                              <button
                                type="button"
                                data-testid={`drawer-cmt-template-copy-${idx}`}
                                onClick={() =>
                                  void handleCopyCommentTemplate(tpl, idx)
                                }
                                className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer transition ${
                                  isCopied
                                    ? "bg-emerald-600 text-white"
                                    : "bg-violet-600 hover:bg-violet-700 text-white"
                                }`}
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    Đã copy
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {cellComments.length > 0 && (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {cellComments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl bg-violet-50/70 border border-violet-100 px-3 py-2 text-[11px]"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-violet-800">
                              +{c.commentCount} cmt
                            </span>
                            <span className="text-slate-400 font-mono text-[10.5px]">
                              {c.loggedDate}
                            </span>
                          </div>
                          {c.note && (
                            <div className="text-slate-700 whitespace-pre-line mt-0.5 leading-relaxed">
                              {c.note}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={handleAddCellComment}
                    className="rounded-2xl border border-violet-200/80 bg-violet-50/35 p-3 space-y-2.5"
                  >
                    <div className="flex items-end gap-2">
                      <div className="w-24 shrink-0">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Số comment
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          data-testid="drawer-cmt-count-input"
                          value={cmtCount}
                          onChange={(e) => setCmtCount(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-extrabold text-center focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        data-testid="drawer-cmt-submit-btn"
                        disabled={savingCmt}
                        className="ml-auto rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 font-extrabold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {savingCmt ? "..." : "+ Ghi cmt"}
                      </button>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Nội dung comment
                      </label>
                      <textarea
                        rows={3}
                        data-testid="drawer-cmt-content-input"
                        value={cmtContent}
                        onChange={(e) => setCmtContent(e.target.value)}
                        placeholder="Nhập nội dung comment seeding..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 leading-relaxed focus:border-violet-500 focus:outline-none resize-y"
                      />
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer — Thao tác 1 chạm cho Chế độ Chạy liên tục vs Lưu đơn lẻ */}
        <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {dispatch ? (
            <button
              type="button"
              disabled={deletingCell || savingCell}
              onClick={() => void handleClearCell()}
              className="rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deletingCell ? "Đang xóa..." : "Xóa ô"}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              {runner
                ? "Tự nhớ Nick đã dùng khi chuyển sang Group tiếp theo"
                : "Ô mới — bấm Lưu để ghi nhận"}
            </span>
          )}

          {runner ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="runner-footer-skip-btn"
                disabled={savingCell}
                onClick={runner.onSkip}
                className="rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-600 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Bỏ qua
              </button>

              {status === "REJECTED" && (
                <button
                  type="button"
                  data-testid="runner-rejected-next-btn"
                  disabled={savingCell}
                  onClick={() => void saveCellWithStatus("REJECTED", true)}
                  className="rounded-2xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  {savingCell
                    ? "Đang lưu..."
                    : isLastRunnerStep
                      ? "Lưu Bị xóa & Xong"
                      : "Lưu Bị xóa & Tiếp"}
                  {!isLastRunnerStep && <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              )}

              <button
                type="button"
                data-testid="runner-waiting-next-btn"
                disabled={savingCell}
                onClick={() =>
                  void saveCellWithStatus("WAITING_APPROVAL", true)
                }
                className={`rounded-2xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition ${
                  runner.mode === "SEED_POST" &&
                  group.postingRule === "APPROVAL_REQUIRED"
                    ? "bg-amber-500 hover:bg-amber-600 text-white shadow-sm ring-2 ring-amber-300"
                    : "bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {savingCell
                  ? "Đang lưu..."
                  : runner.mode === "REVIEW_WAITING"
                    ? isLastRunnerStep
                      ? "Vẫn chờ & Xong"
                      : "Vẫn chờ & Tiếp"
                    : isLastRunnerStep
                      ? "Chờ duyệt & Xong"
                      : "Chờ duyệt & Tiếp"}
                {!isLastRunnerStep && <ChevronRight className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                data-testid="runner-published-next-btn"
                disabled={savingCell}
                onClick={() => void saveCellWithStatus("PUBLISHED", true)}
                className={`rounded-2xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition ${
                  runner.mode === "REVIEW_WAITING" ||
                  group.postingRule !== "APPROVAL_REQUIRED"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-200"
                    : "bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingCell
                  ? "Đang lưu..."
                  : isLastRunnerStep
                    ? "Đã lên & Hoàn tất"
                    : "Đã lên & Tiếp"}
                {!isLastRunnerStep && <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                form="matrix-cell-form"
                data-testid="drawer-save-cell-btn"
                disabled={savingCell}
                className="clay-btn-ocean rounded-2xl px-5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCell ? "Đang lưu..." : "Lưu ô này"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox phóng to ảnh đính kèm */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[150] bg-slate-950/85 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLightboxImg(null);
          }}
        >
          <div className="relative max-w-4xl max-h-[88vh] flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-white text-slate-800 shadow-lg inline-flex items-center justify-center cursor-pointer"
              aria-label="Đóng ảnh"
            >
              <X className="w-4 h-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImg.url}
              alt={lightboxImg.label}
              className="max-w-full max-h-[82vh] rounded-2xl object-contain bg-white"
            />
            <div className="text-xs font-bold text-white/90">
              {lightboxImg.label}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
