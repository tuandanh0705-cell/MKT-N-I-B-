"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Building2,
  Check,
  ExternalLink,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  MessageSquare,
  MessageSquareText,
  RefreshCw,
  Send,
  User,
  X,
  ZoomIn,
} from "lucide-react";
import { DemoImageLightbox } from "@/components/demo-image-lightbox";
import { useToast } from "@/components/toast-provider";
import {
  getStickerNameFromContent,
  isImageOrStickerAttachment,
  isPureEmojiMessage,
  isStickerMessage,
} from "@/lib/chat-stickers";
import { ASSET_KIND_LABEL } from "@/lib/constants";
import {
  formatVnChatDateDivider,
  formatVnChatDateTime,
  formatVnDateTime,
  getVnDateString,
} from "@/lib/dates";
import { useImeComposerGuard } from "@/lib/ime";
import type { PublicOrderStageInfo } from "@/lib/external-order";
import type { TaskType } from "@/generated/prisma/client";

export interface TrackedDemoAsset {
  id: string;
  kind: string;
  label: string;
  url: string;
  previewUrl: string | null;
  isInlineImage: boolean;
  domainLabel: string;
  version: number;
  createdAt: string;
}

export interface TrackedOrderData {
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
  commentCount?: number;
  demoAssets?: TrackedDemoAsset[];
  deliverables: Array<{
    id: string;
    kind: string;
    label: string;
    url: string;
    createdAt: string;
  }>;
}

interface PublicCommentItem {
  id: string;
  content: string;
  attachmentUrl: string | null;
  isExternal: boolean;
  authorName: string;
  authorBadge: string;
  avatarColor: string;
  createdAt: string;
  pending?: boolean;
}

const TRACK_STEPS = [
  { step: 1, title: "Tiếp nhận & Duyệt Brief", short: "Tiếp nhận" },
  { step: 2, title: "Đang sản xuất", short: "Sản xuất" },
  { step: 3, title: "Kiểm duyệt QC", short: "Duyệt QC" },
  { step: 4, title: "Hoàn thành & Bàn giao", short: "Bàn giao" },
] as const;

function formatShortVnTime(input: string | Date): string {
  return formatVnChatDateTime(input);
}

function renderTextWithLinks(text: string, isMine: boolean) {
  const parts = text.split(/(https?:\/\/[^\s]+)/gi);
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline break-all font-medium ${
            isMine
              ? "text-amber-200 hover:text-white"
              : "text-sky-600 hover:text-sky-800"
          }`}
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được file ảnh"));
    reader.onload = () => {
      const img = document.createElement("img");
      img.onerror = () => reject(new Error("File không phải ảnh hợp lệ"));
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(
          1,
          maxDim / Math.max(img.width || 1, img.height || 1)
        );
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function normalizeChronological(list: PublicCommentItem[]): PublicCommentItem[] {
  return [...list].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

function getKindBadgeStyle(kind: string): string {
  if (kind === "FINAL") {
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }
  if (kind === "PUBLISHED_LINK") {
    return "bg-blue-100 text-blue-800 border-blue-200";
  }
  return "bg-amber-100 text-amber-800 border-amber-200";
}

interface PublicOrderTrackingPanelProps {
  order: TrackedOrderData;
  refreshing?: boolean;
  onRefresh?: () => void;
}

export function PublicOrderTrackingPanel({
  order,
  refreshing = false,
  onRefresh,
}: PublicOrderTrackingPanelProps) {
  const { showToast } = useToast();

  // Lightbox xem ảnh Demo & ảnh trong Chat
  const [lightboxImages, setLightboxImages] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState<string>("");

  // State cho Chat & Feedback trực tiếp hai chiều
  const [comments, setComments] = useState<PublicCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [senderNameDraft, setSenderNameDraft] = useState(
    order.externalSenderName || ""
  );
  const [prevCode, setPrevCode] = useState(order.code);
  const [draft, setDraft] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [honeypot, setHoneypot] = useState("");

  const commentsRef = useRef<PublicCommentItem[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const feedbackIme = useImeComposerGuard(
    setDraft,
    useCallback(() => inputRef.current, [])
  );

  if (prevCode !== order.code) {
    setPrevCode(order.code);
    setSenderNameDraft(order.externalSenderName || "");
    setComments([]);
    setLoadingComments(true);
    setDraft("");
    setAttachmentUrl("");
    setShowLinkInput(false);
  }

  useEffect(() => {
    commentsRef.current = comments;
  }, [comments]);

  const scrollToBottom = useCallback((smooth = false) => {
    requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (!el) return;
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
    });
  }, []);

  // Tải lịch sử Chat & Feedback + tự động đồng bộ tin nhắn mới từ Team MKT (dừng khi tab ẩn / rảnh >10 phút)
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let lastActivityAt = Date.now();
    let lastVisibleSyncAt = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const IDLE_STOP_MS = 10 * 60_000;

    const getPollDelay = () => {
      const idleMs = Date.now() - lastActivityAt;
      if (idleMs < 30_000) return 5000;
      if (idleMs < 120_000) return 12_000;
      return 25_000;
    };

    const scheduleNext = () => {
      if (!active) return;
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastActivityAt >= IDLE_STOP_MS) return;
      timerId = setTimeout(() => {
        void pollIncremental().finally(scheduleNext);
      }, getPollDelay());
    };

    const loadInitial = async () => {
      try {
        const res = await fetch(
          `/api/intake/public/comments?code=${encodeURIComponent(order.code)}`
        );
        if (!res.ok || !active) return;
        const data = await res.json();
        const loaded = normalizeChronological(
          (data.comments || []) as PublicCommentItem[]
        );
        setComments((prev) => {
          const pendingOnes = prev.filter((c) => c.pending);
          const merged = [...loaded, ...pendingOnes];
          commentsRef.current = merged;
          return merged;
        });
        scrollToBottom(false);
      } catch {
        // Giữ nguyên dữ liệu hiện có nếu mạng chập chờn
      } finally {
        if (active) setLoadingComments(false);
      }
    };

    const pollIncremental = async () => {
      if (document.visibilityState !== "visible" || inFlight) return;
      inFlight = true;
      try {
        const confirmed = commentsRef.current.filter((c) => !c.pending);
        const lastConfirmed = confirmed[confirmed.length - 1];
        const url = lastConfirmed
          ? `/api/intake/public/comments?code=${encodeURIComponent(
              order.code
            )}&after=${encodeURIComponent(
              new Date(lastConfirmed.createdAt).toISOString()
            )}`
          : `/api/intake/public/comments?code=${encodeURIComponent(order.code)}`;

        const res = await fetch(url);
        if (!res.ok || !active) return;
        const data = await res.json();
        const incoming = (data.comments || []) as PublicCommentItem[];
        if (incoming.length === 0) return;

        let changed = false;
        setComments((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          const uniqueNew = incoming.filter((c) => !existingIds.has(c.id));
          if (uniqueNew.length === 0) return prev;
          changed = true;
          const next = normalizeChronological([...prev, ...uniqueNew]);
          commentsRef.current = next;
          return next;
        });

        if (changed) {
          lastActivityAt = Date.now();
          scrollToBottom(true);
        }
      } catch {
        // Bỏ qua lỗi thoáng qua
      } finally {
        inFlight = false;
      }
    };

    void loadInitial().finally(scheduleNext);

    const onVisible = () => {
      if (document.visibilityState !== "visible") {
        if (timerId) {
          clearTimeout(timerId);
          timerId = null;
        }
        return;
      }
      const now = Date.now();
      lastActivityAt = now;
      if (now - lastVisibleSyncAt < 1500) {
        scheduleNext();
        return;
      }
      lastVisibleSyncAt = now;
      void pollIncremental().finally(scheduleNext);
    };

    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [order.code, scrollToBottom]);

  const demoAssets = useMemo(() => order.demoAssets ?? [], [order.demoAssets]);

  const visualDemoItems = useMemo(
    () =>
      demoAssets.filter(
        (a): a is TrackedDemoAsset & { previewUrl: string } =>
          Boolean(a.previewUrl)
      ),
    [demoAssets]
  );

  const linkOnlyDemoItems = useMemo(
    () => demoAssets.filter((a) => !a.previewUrl),
    [demoAssets]
  );

  function openDemoLightbox(idx: number) {
    const urls = visualDemoItems.map((it) => it.previewUrl);
    if (urls.length === 0) return;
    setLightboxImages(urls);
    setLightboxIndex(idx);
    setLightboxTitle(`${order.code} — ${order.title}`);
  }

  function openSingleImageLightbox(url: string, titleLabel: string) {
    setLightboxImages([url]);
    setLightboxIndex(0);
    setLightboxTitle(titleLabel);
  }

  async function handleAttachImage(file: File | null | undefined) {
    if (!file) return;
    setUploadingImage(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (dataUrl.length > 900_000) {
        showToast(
          "Ảnh quá nặng sau khi nén, vui lòng chọn ảnh nhỏ hơn.",
          "error"
        );
        return;
      }
      setAttachmentUrl(dataUrl);
      setShowLinkInput(false);
    } catch {
      showToast("Không đọc được file ảnh.", "error");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSendFeedback(
    e?: React.FormEvent,
    overrideText?: string
  ) {
    e?.preventDefault();
    const cleanText =
      overrideText !== undefined
        ? overrideText.trim()
        : feedbackIme.readLatestDraft(draft).trim();
    const cleanUrl = attachmentUrl.trim();
    if (!cleanText && !cleanUrl) return;

    const senderLabel =
      senderNameDraft.trim() || order.externalSenderName || "Phòng ban đặt đơn";
    const isDataImage = Boolean(cleanUrl && /^data:image\//i.test(cleanUrl));
    const displayContent =
      cleanText ||
      (isDataImage
        ? "🖼️ Đã gửi 1 ảnh minh họa feedback"
        : "📎 Đã gửi 1 liên kết tham khảo");

    const tempId = `temp-pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimistic: PublicCommentItem = {
      id: tempId,
      content: displayContent,
      attachmentUrl: cleanUrl || null,
      isExternal: true,
      authorName: senderLabel,
      authorBadge: order.externalDepartment || "Phòng ban ngoài",
      avatarColor: "#ea580c",
      createdAt: new Date().toISOString(),
      pending: true,
    };

    setComments((prev) => {
      const next = [...prev, optimistic];
      commentsRef.current = next;
      return next;
    });
    feedbackIme.clearDraftSafely(cleanText);
    setAttachmentUrl("");
    setShowLinkInput(false);
    scrollToBottom(true);

    const runPost = async () => {
      try {
        const res = await fetch("/api/intake/public/comments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: order.code,
            senderName: senderLabel,
            content: cleanText,
            attachmentUrl: cleanUrl || null,
            website: honeypot,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setComments((prev) => {
            const next = prev.filter((c) => c.id !== tempId);
            commentsRef.current = next;
            return next;
          });
          setDraft((cur) => (cur ? cur : cleanText));
          if (cleanUrl) setAttachmentUrl((cur) => (cur ? cur : cleanUrl));
          showToast(data.error || "Không gửi được feedback.", "error");
          return;
        }

        const saved = data.comment as PublicCommentItem;
        setComments((prev) => {
          const alreadyExists = prev.some((c) => c.id === saved.id);
          const replaced = alreadyExists
            ? prev.filter((c) => c.id !== tempId)
            : prev.map((c) => (c.id === tempId ? saved : c));
          const normalized = normalizeChronological(replaced);
          commentsRef.current = normalized;
          return normalized;
        });
        showToast("Đã gửi feedback trực tiếp tới Team Marketing!");
      } catch {
        setComments((prev) => {
          const next = prev.filter((c) => c.id !== tempId);
          commentsRef.current = next;
          return next;
        });
        setDraft((cur) => (cur ? cur : cleanText));
        if (cleanUrl) setAttachmentUrl((cur) => (cur ? cur : cleanUrl));
        showToast("Lỗi kết nối máy chủ khi gửi feedback.", "error");
      }
    };

    const nextQueued = sendQueueRef.current.catch(() => {}).then(runPost);
    sendQueueRef.current = nextQueued;
    await nextQueued;
  }

  return (
    <div
      data-testid="public-tracked-result"
      className="rounded-2xl border-2 border-slate-200 bg-slate-50/50 p-4 sm:p-5 space-y-5"
    >
      {/* Header mã đơn + trạng thái + nút Làm mới */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-black rounded-lg bg-slate-900 text-amber-300 px-2.5 py-1">
              {order.code}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${order.stage.badgeClass}`}
            >
              {order.stage.label}
            </span>
            {order.isRushOrder && (
              <span className="rounded-full bg-rose-100 border border-rose-200 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-700">
                ⚡ Đơn Gấp (&lt; 7 ngày)
              </span>
            )}
          </div>
          <h3 className="text-base sm:text-lg font-black text-slate-900">
            {order.title}
          </h3>
          <p className="text-xs text-slate-600">{order.stage.description}</p>
        </div>

        {onRefresh && (
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-60 px-3 py-1.5 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Làm mới
          </button>
        )}
      </div>

      {/* Thanh tiến độ 4 bước */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {TRACK_STEPS.map((st) => {
          const reached = order.stage.step >= st.step;
          const isCurrent = order.stage.step === st.step;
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

      {/* Ghi chú phản hồi chính thức từ Leader MKT */}
      {order.externalPublicNote && (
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
              {order.externalPublicNote}
            </p>
          </div>
        </div>
      )}

      {/* Tóm tắt thông tin đơn */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-white border border-slate-200 p-3.5 text-xs">
        <div>
          <div className="text-[11px] text-slate-400 font-semibold">
            Phòng ban / Người gửi
          </div>
          <div className="font-bold text-slate-800 mt-0.5">
            {order.externalDepartment || "Phòng ban ngoài"}
            {order.externalSenderName ? ` — ${order.externalSenderName}` : ""}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400 font-semibold">
            Loại &amp; Số lượng
          </div>
          <div className="font-bold text-slate-800 mt-0.5">
            {order.taskTypeLabel} ({order.quantity})
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400 font-semibold">
            Deadline dự kiến
          </div>
          <div className="font-bold text-slate-800 mt-0.5">
            {order.dueAt ? formatVnDateTime(order.dueAt) : "Chưa chốt"}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400 font-semibold">
            Cập nhật gần nhất
          </div>
          <div className="font-bold text-slate-800 mt-0.5">
            {formatVnDateTime(order.updatedAt)}
          </div>
        </div>
      </div>

      {/* =================================================================
          KHU VỰC 1: XEM DEMO & THÀNH PHẨM GẮN LÊN (Ở MỌI GIAI ĐOẠN)
         ================================================================= */}
      <section
        data-testid="public-demo-section"
        className="rounded-2xl border border-amber-200/90 bg-white overflow-hidden shadow-2xs"
      >
        <div className="px-4 py-3 border-b border-amber-100 bg-gradient-to-r from-amber-50/90 via-white to-orange-50/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Demo &amp; Thành phẩm gắn lên
              </h4>
              <p className="text-[11px] text-slate-500">
                Bấm vào ảnh để phóng to xem chi tiết, hoặc mở trực tiếp link Demo / Final bên dưới.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-amber-100/90 border border-amber-200 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900 shrink-0">
            {demoAssets.length} mục đính kèm
          </span>
        </div>

        <div className="p-4 space-y-4">
          {demoAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center space-y-1">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                <ImageIcon className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-600">
                Chưa có bản Demo nào được gắn lên
              </p>
              <p className="text-[11px] text-slate-400">
                Ngay khi Team Marketing gắn ảnh Demo hoặc link Drive / Canva, sản phẩm sẽ hiện tại đây để anh/chị xem và góp ý trực tiếp.
              </p>
            </div>
          ) : (
            <>
              {/* Lưới xem ảnh Demo trực quan (bấm phóng to Lightbox) */}
              {visualDemoItems.length > 0 && (
                <div
                  data-testid="public-demo-gallery"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
                >
                  {visualDemoItems.map((asset, idx) => (
                    <div
                      key={asset.id}
                      data-testid={`public-demo-image-card-${idx + 1}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden flex flex-col group"
                    >
                      <button
                        type="button"
                        onClick={() => openDemoLightbox(idx)}
                        className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden cursor-pointer block"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={asset.previewUrl}
                          alt={asset.label}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-200"
                        />
                        <div className="absolute top-2 left-2 flex items-center gap-1">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold shadow-2xs ${getKindBadgeStyle(
                              asset.kind
                            )}`}
                          >
                            {ASSET_KIND_LABEL[asset.kind] || asset.kind}
                          </span>
                          <span className="rounded-md bg-slate-900/75 text-white px-1.5 py-0.5 text-[10px] font-bold">
                            v{asset.version}
                          </span>
                        </div>
                        <span className="absolute bottom-2 right-2 rounded-lg bg-slate-900/75 text-white px-2 py-1 text-[10.5px] font-bold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                          <ZoomIn className="w-3 h-3" />
                          Phóng to
                        </span>
                      </button>

                      <div className="p-2.5 flex items-center justify-between gap-2 bg-white border-t border-slate-100">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">
                            {asset.label || `Bản demo #${idx + 1}`}
                          </div>
                          <div className="text-[10.5px] text-slate-400">
                            {asset.domainLabel} • {formatShortVnTime(asset.createdAt)}
                          </div>
                        </div>
                        <a
                          href={asset.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Mở ảnh / file ở tab mới"
                          className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 p-1.5 text-slate-600 shrink-0 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Danh sách link Demo / Canva / Drive / Video không phải ảnh trực tiếp */}
              {linkOnlyDemoItems.length > 0 && (
                <div
                  data-testid="public-demo-links"
                  className="space-y-2"
                >
                  {linkOnlyDemoItems.map((asset, idx) => (
                    <div
                      key={asset.id}
                      data-testid={`public-demo-link-card-${idx + 1}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${getKindBadgeStyle(
                              asset.kind
                            )}`}
                          >
                            {ASSET_KIND_LABEL[asset.kind] || asset.kind}
                          </span>
                          <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                            {asset.domainLabel}
                          </span>
                          <span className="text-[10.5px] text-slate-400">
                            v{asset.version} • {formatShortVnTime(asset.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {asset.label || "Bản demo / file đính kèm"}
                        </div>
                      </div>

                      <a
                        href={asset.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-2xl clay-btn-ocean px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Mở xem ngay
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Khối nổi bật Thành phẩm bàn giao Final khi đơn đã hoàn tất */}
          {order.stage.isCompleted && (
            <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
                <FileCheck2 className="w-4 h-4 text-emerald-600" />
                Thành phẩm bàn giao chính thức
              </div>
              {order.deliverables.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {order.deliverables.map((d) => (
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
                  Đơn đã hoàn tất duyệt Final. Anh/chị có thể tải từ mục Demo bên trên hoặc nhắn trực tiếp ở khung Chat bên dưới để nhận file gốc.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* =================================================================
          KHU VỰC 2: CHAT & FEEDBACK TRỰC TIẾP VỚI TEAM MARKETING
         ================================================================= */}
      <section
        data-testid="public-feedback-chat"
        className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs flex flex-col"
      >
        <div className="px-4 py-3 border-b border-slate-100 bg-gradient-to-r from-orange-50/80 via-white to-sky-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Chat &amp; Feedback trực tiếp ({order.code})
              </h4>
              <p className="text-[11px] text-slate-500">
                Nhắn góp ý chỉnh sửa trực tiếp cho Team Marketing (có thể dán ảnh chụp màn hình bằng Ctrl+V).
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700 shrink-0">
            {comments.length} tin
          </span>
        </div>

        {/* Danh sách tin nhắn hai chiều */}
        <div
          ref={scrollContainerRef}
          data-testid="public-feedback-stream"
          className="p-3.5 space-y-3 overflow-y-auto bg-[#FFFDF8] max-h-[380px] min-h-[160px]"
        >
          {loadingComments ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Đang tải lịch sử Chat &amp; Feedback...
            </div>
          ) : comments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 space-y-1">
              <p className="font-bold text-slate-500">
                Chưa có trao đổi nào trên đơn này.
              </p>
              <p className="text-[11px]">
                Anh/chị có thể nhắn góp ý chi tiết, yêu cầu chỉnh sửa demo hoặc dán ảnh khoanh vùng lỗi ngay bên dưới — tin sẽ đồng bộ thẳng vào phòng làm việc của Team MKT.
              </p>
            </div>
          ) : (
            comments.map((c, idx) => {
              const isMine = c.isExternal;
              const isSticker =
                isStickerMessage(c.content, c.attachmentUrl) &&
                Boolean(c.attachmentUrl);
              const isImgAtt = isImageOrStickerAttachment(c.attachmentUrl);
              const cDate = new Date(c.createdAt);
              const cDateKey = Number.isNaN(cDate.getTime())
                ? ""
                : getVnDateString(cDate);
              const prevComment = idx > 0 ? comments[idx - 1] : null;
              const prevDate = prevComment
                ? new Date(prevComment.createdAt)
                : null;
              const prevDateKey =
                prevDate && !Number.isNaN(prevDate.getTime())
                  ? getVnDateString(prevDate)
                  : "";
              const showDateDivider = Boolean(
                cDateKey && cDateKey !== prevDateKey
              );

              return (
                <Fragment key={c.id}>
                  {showDateDivider && (
                    <div className="flex items-center justify-center my-2">
                      <span className="rounded-full border border-slate-200 bg-white/95 px-2.5 py-0.5 text-[10px] font-bold text-slate-500 shadow-2xs">
                        {formatVnChatDateDivider(c.createdAt)}
                      </span>
                    </div>
                  )}
                  <div
                    data-testid={
                      isMine ? "public-msg-external" : "public-msg-team"
                    }
                    className={`flex items-end gap-2 ${
                      isMine ? "justify-end" : "justify-start"
                    }`}
                  >
                  {!isMine && (
                    <div
                      className="w-7 h-7 rounded-full text-white text-[11px] font-black flex items-center justify-center shrink-0 shadow-2xs"
                      style={{ backgroundColor: c.avatarColor || "#0B2545" }}
                      title={c.authorName}
                    >
                      {c.authorName.trim().slice(0, 1).toUpperCase() || "M"}
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] flex flex-col space-y-0.5 ${
                      isMine ? "items-end" : "items-start"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 px-1 text-[10.5px] text-slate-500">
                      <span className="font-bold text-slate-700">
                        {c.authorName}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.2 text-[9.5px] font-bold ${
                          isMine
                            ? "bg-orange-100 text-orange-800"
                            : c.authorBadge === "Leader MKT"
                              ? "bg-blue-600 text-white shadow-sm"
                              : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {c.authorBadge}
                      </span>
                      <span>
                        •{" "}
                        {c.pending
                          ? "Đang gửi..."
                          : formatShortVnTime(c.createdAt)}
                      </span>
                    </div>

                    {isSticker && c.attachmentUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          openSingleImageLightbox(
                            c.attachmentUrl!,
                            getStickerNameFromContent(c.content)
                          )
                        }
                        className="block p-1 rounded-2xl hover:scale-105 transition cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={c.attachmentUrl}
                          alt={getStickerNameFromContent(c.content)}
                          className="w-24 h-24 object-contain select-none"
                        />
                      </button>
                    ) : !c.attachmentUrl && isPureEmojiMessage(c.content) ? (
                      <div className="px-1 py-0.5 text-3xl leading-none">
                        {c.content}
                      </div>
                    ) : (
                      <div
                        className={`rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-xs whitespace-pre-wrap break-words transition-opacity ${
                          c.pending ? "opacity-75" : ""
                        } ${
                          isMine
                            ? "clay-sidebar !rounded-none !border-0 text-white rounded-br-sm"
                            : "bg-white text-slate-800 border border-blue-200/80 rounded-bl-sm"
                        }`}
                      >
                        {renderTextWithLinks(c.content, isMine)}

                        {c.attachmentUrl && (
                          <div className="mt-2 pt-1.5 border-t border-current/15">
                            {isImgAtt ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openSingleImageLightbox(
                                    c.attachmentUrl!,
                                    `Ảnh feedback — ${order.code}`
                                  )
                                }
                                className="block rounded-xl overflow-hidden border border-black/10 hover:opacity-95 cursor-pointer"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={c.attachmentUrl}
                                  alt="Ảnh minh họa feedback"
                                  className="max-h-44 w-auto object-cover rounded-xl"
                                />
                              </button>
                            ) : (
                              <a
                                href={c.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 text-[11px] font-bold underline ${
                                  isMine ? "text-amber-300" : "text-sky-600"
                                }`}
                              >
                                <ExternalLink className="w-3 h-3" />
                                Mở link tham khảo
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  </div>
                </Fragment>
              );
            })
          )}
        </div>

        {/* Khung soạn & gửi Feedback */}
        <form
          onSubmit={handleSendFeedback}
          className="border-t border-slate-100 bg-white p-3 space-y-2.5"
        >
          {/* Honeypot */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />

          {/* Thanh định danh người nhắn */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <label className="inline-flex items-center gap-1 font-bold text-slate-500">
              <User className="w-3.5 h-3.5 text-orange-500" />
              Gửi với tên:
            </label>
            <input
              type="text"
              data-testid="public-feedback-sender-name"
              value={senderNameDraft}
              onChange={(e) => setSenderNameDraft(e.target.value)}
              placeholder="Tên của anh/chị..."
              className="rounded-lg border border-slate-200 bg-slate-50 focus:bg-white px-2.5 py-1 text-xs font-bold text-slate-800 focus:border-orange-500 focus:outline-none w-44 sm:w-52"
            />
            {order.externalDepartment && (
              <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10.5px] font-bold text-orange-800">
                <Building2 className="w-3 h-3" />
                {order.externalDepartment}
              </span>
            )}
          </div>

          {attachmentUrl && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-[11px]">
              {isImageOrStickerAttachment(attachmentUrl) ? (
                <div className="flex items-center gap-2 min-w-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={attachmentUrl}
                    alt="Preview"
                    className="w-9 h-9 rounded-lg object-cover border border-sky-200 shrink-0"
                  />
                  <span className="font-semibold text-sky-900 truncate">
                    Ảnh minh họa feedback sẵn sàng gửi
                  </span>
                </div>
              ) : (
                <span className="font-semibold text-sky-900 truncate">
                  🔗 {attachmentUrl}
                </span>
              )}
              <button
                type="button"
                onClick={() => setAttachmentUrl("")}
                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                title="Gỡ đính kèm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {showLinkInput && (
            <input
              type="url"
              data-testid="public-feedback-link-input"
              value={attachmentUrl.startsWith("data:image/") ? "" : attachmentUrl}
              onChange={(e) => setAttachmentUrl(e.target.value)}
              placeholder="Dán link Drive / Canva / Figma góp ý (https://...)"
              className="w-full rounded-xl border border-sky-200 bg-slate-50 focus:bg-white px-3 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
            />
          )}

          <div className="flex items-end gap-1.5">
            <div className="flex items-center gap-0.5 shrink-0 pb-1">
              <label
                title="Tải ảnh minh họa feedback (hoặc Ctrl+V dán trực tiếp)"
                className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 cursor-pointer transition"
              >
                <ImagePlus className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingImage}
                  onChange={(e) => {
                    void handleAttachImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => setShowLinkInput((v) => !v)}
                title="Đính kèm link tham khảo"
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  showLinkInput
                    ? "bg-sky-100 text-sky-700"
                    : "text-slate-500 hover:text-sky-700 hover:bg-sky-50"
                }`}
              >
                <Link2 className="w-4 h-4" />
              </button>
            </div>

            <textarea
              ref={inputRef}
              rows={2}
              data-testid="public-feedback-input"
              value={draft}
              onChange={feedbackIme.handleChange}
              onCompositionStart={feedbackIme.handleCompositionStart}
              onCompositionEnd={feedbackIme.handleCompositionEnd}
              onKeyDown={(e) => {
                feedbackIme.handleEnterToSend(e, (committedText) =>
                  handleSendFeedback(undefined, committedText)
                );
              }}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                for (let i = 0; i < items.length; i++) {
                  if (items[i].type.startsWith("image/")) {
                    const file = items[i].getAsFile();
                    if (file) {
                      e.preventDefault();
                      void handleAttachImage(file);
                      break;
                    }
                  }
                }
              }}
              placeholder="Nhập feedback chỉnh sửa demo (Enter để gửi, Shift+Enter xuống dòng, Ctrl+V dán ảnh)..."
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white px-3 py-2 text-xs sm:text-sm focus:border-orange-500 focus:outline-none resize-none"
            />

            <button
              type="submit"
              data-testid="public-feedback-send-btn"
              disabled={uploadingImage || (!draft.trim() && !attachmentUrl.trim())}
              className="rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-45 text-white px-3.5 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition shadow-2xs"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Gửi feedback</span>
            </button>
          </div>
        </form>
      </section>

      {/* Lightbox phóng to ảnh Demo & ảnh trong Chat */}
      <DemoImageLightbox
        images={lightboxImages}
        activeIndex={lightboxIndex}
        title={lightboxTitle}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />
    </div>
  );
}
