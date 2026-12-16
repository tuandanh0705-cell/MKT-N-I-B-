"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Film,
  GripVertical,
  ImagePlus,
  Link2,
  Loader2,
  Monitor,
  Play,
  Smartphone,
  X,
  ZoomIn,
} from "lucide-react";
import { DemoImageLightbox } from "@/components/demo-image-lightbox";
import {
  FacebookMockupCard,
  InstagramMockupCard,
  MockupLightboxProvider,
  ThreadsMockupCard,
  TikTokMockupCard,
  normalizePlatformToMockup,
  type InstagramVariant,
  type SocialMockupData,
  type SocialMockupPlatform,
} from "@/components/social-mockup-cards";
import { FbLayoutSelector } from "@/components/fb-layout-selector";
import { uploadDemoVideoFile } from "@/lib/asset-video-client";
import {
  buildGoogleDriveThumbnailUrl,
  extractGoogleDriveFileId,
  isGoogleDriveVideoUrl,
  isVideoMediaUrl,
  markGoogleDriveVideoUrl,
} from "@/lib/inline-media";
import {
  compareFileNamesNaturally,
  extractAssetPreviewMedia,
} from "@/lib/output-helpers";

export interface DraftDemoImageItem {
  key: string;
  url: string;
  label: string;
}

export interface SavedPreviewAssetItem {
  id: string;
  url: string;
  label: string;
  sortOrder?: number | null;
}

interface UnifiedStripItem {
  key: string;
  kind: "SAVED" | "DRAFT" | "EXTRA";
  mediaType: "IMAGE" | "VIDEO";
  assetId?: string;
  draftKey?: string;
  rawUrl: string;
  previewUrl: string;
  label: string;
}

interface FacebookPostPreviewProps {
  pageName: string;
  pageColor?: string;
  caption: string;
  platform?: string;
  postFormat?: string | null;
  description?: string | null;
  layout?: string;
  onChangeLayout?: (nextLayout: string) => void;
  hideLayoutSelector?: boolean;
  /** Danh sách asset ảnh đã lưu trong DB (đã sắp theo sortOrder chuẩn) */
  savedAssets?: SavedPreviewAssetItem[];
  /** Danh sách ảnh nháp mới chọn (có kèm tên file gốc) */
  draftDemoItems?: DraftDemoImageItem[];
  onDraftDemoItemsChange?: (items: DraftDemoImageItem[]) => void;
  /** Tương thích ngược nếu caller chỉ truyền mảng URL ảnh nháp */
  draftDemoImages?: string[];
  onDemoImagesChange?: (urls: string[]) => void;
  /** Thứ tự hợp nhất (saved:<id> & draft:<key>) dùng khi trộn kéo thả ảnh cũ + ảnh mới */
  unifiedOrderKeys?: string[];
  onUnifiedOrderKeysChange?: (keys: string[]) => void;
  /** Callback lưu ngay ảnh mới lên server (dùng ở Output Check & Task Drawer) */
  onPersistNewImages?: (
    items: Array<{ url: string; label: string }>
  ) => Promise<void> | void;
  /** Callback lưu thứ tự mới cho các ảnh đã lưu trong DB */
  onReorderSavedAssets?: (orderedAssetIds: string[]) => Promise<void> | void;
  /** Callback gỡ một ảnh đã lưu khỏi DB */
  onRemoveSavedAsset?: (assetId: string) => Promise<void> | void;
  mediaUrl?: string | null;
  mediaUrls?: string[];
  title?: string;
}

const PREVIEW_PLATFORMS: Array<{
  id: SocialMockupPlatform;
  label: string;
  icon: string;
}> = [
  { id: "FACEBOOK", label: "Facebook", icon: "f" },
  { id: "INSTAGRAM", label: "Instagram", icon: "◎" },
  { id: "TIKTOK", label: "TikTok", icon: "♪" },
  { id: "THREADS", label: "Threads", icon: "@" },
];

const MAX_UPLOAD_BATCH = 10;

let draftKeySeq = 0;
function createDraftKey(prefix = "img"): string {
  draftKeySeq += 1;
  return `${prefix}-${Date.now()}-${draftKeySeq}`;
}

function fileToSmallDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = document.createElement("img");
      img.onerror = () => reject(new Error("invalid image"));
      img.onload = () => {
        const renderAt = (maxDim: number, quality: number): string => {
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
          if (!ctx) return String(reader.result || "");
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL("image/jpeg", quality);
        };

        // Giữ ảnh sắc nét nhưng đủ gọn (< ~360KB base64) để up 10 ảnh/lượt luôn an toàn trên Vercel
        let out = renderAt(1100, 0.78);
        if (out.length > 360_000) {
          out = renderAt(980, 0.68);
        }
        if (out.length > 420_000) {
          out = renderAt(860, 0.62);
        }
        resolve(out);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function shortenFileLabel(label: string): string {
  const cleaned = (label || "").trim();
  if (!cleaned) return "Media";
  return cleaned.replace(
    /\.(png|jpe?g|webp|gif|bmp|avif|mp4|webm|mov|m4v|ogv)$/i,
    ""
  );
}

function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function FacebookPostPreview({
  pageName,
  pageColor = "#3D2B1F",
  caption,
  platform,
  postFormat,
  description,
  layout = "SINGLE_SQUARE",
  onChangeLayout,
  hideLayoutSelector = false,
  savedAssets,
  draftDemoItems,
  onDraftDemoItemsChange,
  draftDemoImages,
  onDemoImagesChange,
  unifiedOrderKeys,
  onUnifiedOrderKeysChange,
  onPersistNewImages,
  onReorderSavedAssets,
  onRemoveSavedAsset,
  mediaUrl,
  mediaUrls,
  title,
}: FacebookPostPreviewProps) {
  const [selectedPlatform, setSelectedPlatform] =
    useState<SocialMockupPlatform>(() => normalizePlatformToMockup(platform));
  const [igVariant, setIgVariant] = useState<InstagramVariant>(() =>
    layout === "REELS_VERTICAL" ||
    (postFormat || "").toLowerCase().includes("video") ||
    (postFormat || "").toLowerCase().includes("reel")
      ? "REELS"
      : "FEED"
  );
  const [device, setDevice] = useState<"MOBILE" | "DESKTOP">("MOBILE");
  const [internalLayout, setInternalLayout] = useState<string>(layout);
  const [internalDraftItems, setInternalDraftItems] = useState<
    DraftDemoImageItem[]
  >([]);
  const [optimisticOrderKeys, setOptimisticOrderKeys] = useState<
    string[] | null
  >(null);
  const [savingDemoImages, setSavingDemoImages] = useState(false);
  const [uploadingVideoProgress, setUploadingVideoProgress] = useState<
    number | null
  >(null);
  const [videoUploadError, setVideoUploadError] = useState<string | null>(null);
  const [reorderingAssets, setReorderingAssets] = useState(false);
  const [removingAssetId, setRemovingAssetId] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [extraUrlInput, setExtraUrlInput] = useState("");
  const [urlAsDriveVideo, setUrlAsDriveVideo] = useState(false);
  const [showUrlAdd, setShowUrlAdd] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const effectiveLayout = onChangeLayout ? layout : internalLayout;

  const activeDraftItems: DraftDemoImageItem[] = useMemo(() => {
    if (draftDemoItems !== undefined) return draftDemoItems;
    if (draftDemoImages !== undefined) {
      return draftDemoImages.map((url, idx) => ({
        key: `legacy-${idx}-${url.slice(0, 24)}`,
        url,
        label: `Ảnh demo #${idx + 1}`,
      }));
    }
    return internalDraftItems;
  }, [draftDemoItems, draftDemoImages, internalDraftItems]);

  function setDraftItemsList(
    updater: (prev: DraftDemoImageItem[]) => DraftDemoImageItem[]
  ) {
    const next = updater(activeDraftItems);
    if (draftDemoItems === undefined && draftDemoImages === undefined) {
      setInternalDraftItems(next);
    }
    onDraftDemoItemsChange?.(next);
    onDemoImagesChange?.(next.map((item) => item.url));
  }

  function handleChangeLayout(next: string) {
    if (onChangeLayout) {
      onChangeLayout(next);
    } else {
      setInternalLayout(next);
    }
  }

  const attachedUrls = useMemo(() => {
    const list: string[] = [];
    if (savedAssets && savedAssets.length > 0) {
      for (const a of savedAssets) {
        const cleaned = (a.url || "").trim();
        if (cleaned && !list.includes(cleaned)) list.push(cleaned);
      }
    }
    for (const u of mediaUrls || []) {
      const cleaned = (u || "").trim();
      if (cleaned && !list.includes(cleaned)) list.push(cleaned);
    }
    if (mediaUrl && !list.includes(mediaUrl.trim())) {
      list.push(mediaUrl.trim());
    }
    return list;
  }, [savedAssets, mediaUrl, mediaUrls]);

  // Xây dựng danh sách ảnh & video xem trước hợp nhất: đã lưu -> nháp mới thêm -> link ảnh/video ngoài
  const orderedStripItems: UnifiedStripItem[] = useMemo(() => {
    const baseItems: UnifiedStripItem[] = [];
    const seenPreviewUrls = new Set<string>();

    if (savedAssets && savedAssets.length > 0) {
      for (const asset of savedAssets) {
        const media = extractAssetPreviewMedia(asset.url);
        if (!media || seenPreviewUrls.has(media.url)) continue;
        seenPreviewUrls.add(media.url);
        baseItems.push({
          key: `saved:${asset.id}`,
          kind: "SAVED",
          mediaType: media.mediaType,
          assetId: asset.id,
          rawUrl: asset.url,
          previewUrl: media.url,
          label:
            asset.label ||
            (media.mediaType === "VIDEO" ? "Video đính kèm" : "Ảnh đính kèm"),
        });
      }
    }

    for (const draft of activeDraftItems) {
      const media = extractAssetPreviewMedia(draft.url);
      const previewUrl = media?.url || draft.url;
      const mediaType: "IMAGE" | "VIDEO" =
        media?.mediaType || (isVideoMediaUrl(draft.url) ? "VIDEO" : "IMAGE");
      if (!previewUrl || seenPreviewUrls.has(previewUrl)) continue;
      seenPreviewUrls.add(previewUrl);
      baseItems.push({
        key: `draft:${draft.key}`,
        kind: "DRAFT",
        mediaType,
        draftKey: draft.key,
        rawUrl: draft.url,
        previewUrl,
        label:
          draft.label || (mediaType === "VIDEO" ? "Video demo" : "Ảnh demo"),
      });
    }

    // Các URL ảnh/video bổ sung chưa nằm trong savedAssets hoặc draft
    for (const raw of attachedUrls) {
      const media = extractAssetPreviewMedia(raw);
      if (!media || seenPreviewUrls.has(media.url)) continue;
      seenPreviewUrls.add(media.url);
      baseItems.push({
        key: `extra:${media.url}`,
        kind: "EXTRA",
        mediaType: media.mediaType,
        rawUrl: raw,
        previewUrl: media.url,
        label: media.mediaType === "VIDEO" ? "Link video" : "Link ảnh",
      });
    }

    const activeOrder = optimisticOrderKeys ?? unifiedOrderKeys;
    if (!activeOrder || activeOrder.length === 0) {
      return baseItems;
    }

    const byKey = new Map(baseItems.map((it) => [it.key, it]));
    const ordered: UnifiedStripItem[] = [];
    const placed = new Set<string>();
    for (const k of activeOrder) {
      const item = byKey.get(k);
      if (item && !placed.has(k)) {
        ordered.push(item);
        placed.add(k);
      }
    }
    for (const item of baseItems) {
      if (!placed.has(item.key)) {
        ordered.push(item);
      }
    }
    return ordered;
  }, [savedAssets, activeDraftItems, attachedUrls, optimisticOrderKeys, unifiedOrderKeys]);

  const previewMedia = useMemo(
    () => orderedStripItems.map((it) => it.previewUrl),
    [orderedStripItems]
  );

  const canReorder =
    orderedStripItems.length >= 2 &&
    (Boolean(onUnifiedOrderKeysChange) ||
      Boolean(onReorderSavedAssets) ||
      activeDraftItems.length >= 2);

  function autoUpgradeLayoutForCount(nextTotal: number) {
    if (effectiveLayout !== "SINGLE_SQUARE") return;
    if (nextTotal >= 5) {
      handleChangeLayout("ALBUM_5_HORIZONTAL");
    } else if (nextTotal === 4) {
      handleChangeLayout("ALBUM_4");
    } else if (nextTotal === 3) {
      handleChangeLayout("ALBUM_3_HORIZONTAL");
    } else if (nextTotal === 2) {
      handleChangeLayout("ALBUM_2");
    }
  }

  async function commitStripOrder(nextItems: UnifiedStripItem[]) {
    const nextKeys = nextItems.map((it) => it.key);

    // 1. Nếu có mảng draft riêng, đồng bộ thứ tự của draftItems theo thứ tự mới
    if (activeDraftItems.length > 0) {
      const draftOrder = nextItems
        .filter((it) => it.kind === "DRAFT" && it.draftKey)
        .map((it) => it.draftKey!);
      if (draftOrder.length > 0) {
        setDraftItemsList((prev) => {
          const map = new Map(prev.map((d) => [d.key, d]));
          const reordered: DraftDemoImageItem[] = [];
          for (const dk of draftOrder) {
            const found = map.get(dk);
            if (found) reordered.push(found);
          }
          for (const d of prev) {
            if (!draftOrder.includes(d.key)) reordered.push(d);
          }
          return reordered;
        });
      }
    }

    // 2. Nếu parent kiểm soát thứ tự hợp nhất (Khung Viết bài)
    if (onUnifiedOrderKeysChange) {
      onUnifiedOrderKeysChange(nextKeys);
      return;
    }

    // 3. Nếu đang ở chế độ lưu trực tiếp (Output Check / Task Drawer)
    if (onReorderSavedAssets) {
      const nextSavedIds = nextItems
        .filter((it) => it.kind === "SAVED" && it.assetId)
        .map((it) => it.assetId!);
      if (nextSavedIds.length >= 2) {
        setOptimisticOrderKeys(nextKeys);
        setReorderingAssets(true);
        try {
          await onReorderSavedAssets(nextSavedIds);
        } finally {
          setReorderingAssets(false);
          setOptimisticOrderKeys(null);
        }
      }
    }
  }

  function handleMoveItem(fromIdx: number, toIdx: number) {
    if (!canReorder || reorderingAssets) return;
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= orderedStripItems.length) {
      return;
    }
    const next = reorderArray(orderedStripItems, fromIdx, toIdx);
    void commitStripOrder(next);
  }

  function handleSortByNameAscending() {
    if (!canReorder || reorderingAssets) return;
    const sorted = [...orderedStripItems].sort((a, b) =>
      compareFileNamesNaturally(a.label, b.label)
    );
    void commitStripOrder(sorted);
  }

  async function handleRemoveStripItem(item: UnifiedStripItem) {
    if (item.kind === "DRAFT" && item.draftKey) {
      setDraftItemsList((prev) => prev.filter((d) => d.key !== item.draftKey));
      if (onUnifiedOrderKeysChange && unifiedOrderKeys) {
        onUnifiedOrderKeysChange(
          unifiedOrderKeys.filter((k) => k !== item.key)
        );
      }
      return;
    }
    if (item.kind === "SAVED" && item.assetId && onRemoveSavedAsset) {
      setRemovingAssetId(item.assetId);
      try {
        await onRemoveSavedAsset(item.assetId);
      } finally {
        setRemovingAssetId(null);
      }
    }
  }

  async function handleSelectDemoFiles(files: FileList | null) {
    if (!files || files.length === 0) return;

    // Sắp xếp theo tên file số tự nhiên tăng dần (1, 2, 3... 10; 01, 02...; A, B, C...) TRƯỚC khi nén
    const imageFiles = Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .sort((a, b) => compareFileNamesNaturally(a.name, b.name))
      .slice(0, MAX_UPLOAD_BATCH);

    if (imageFiles.length === 0) return;

    const loaded: Array<{ url: string; label: string }> = [];
    for (const file of imageFiles) {
      try {
        const dataUrl = await fileToSmallDataUrl(file);
        loaded.push({
          url: dataUrl,
          label: file.name || `Ảnh demo #${loaded.length + 1}`,
        });
      } catch {
        // Bỏ qua file ảnh lỗi định dạng
      }
    }
    if (loaded.length === 0) return;

    const nextTotal = previewMedia.length + loaded.length;
    if (onPersistNewImages) {
      setSavingDemoImages(true);
      try {
        await onPersistNewImages(loaded);
        autoUpgradeLayoutForCount(nextTotal);
      } finally {
        setSavingDemoImages(false);
      }
      return;
    }

    const newDraftEntries: DraftDemoImageItem[] = loaded.map((entry) => ({
      key: createDraftKey("file"),
      url: entry.url,
      label: entry.label,
    }));
    setDraftItemsList((prev) => [...prev, ...newDraftEntries]);
    if (onUnifiedOrderKeysChange) {
      const currentKeys = orderedStripItems.map((it) => it.key);
      onUnifiedOrderKeysChange([
        ...currentKeys,
        ...newDraftEntries.map((d) => `draft:${d.key}`),
      ]);
    }
    autoUpgradeLayoutForCount(nextTotal);
  }

  async function handleSelectDemoVideos(files: FileList | null) {
    if (!files || files.length === 0) return;
    const videoFiles = Array.from(files).slice(0, 3);
    if (videoFiles.length === 0) return;

    setVideoUploadError(null);
    setUploadingVideoProgress(5);
    const uploaded: Array<{
      url: string;
      label: string;
      width: number | null;
      height: number | null;
    }> = [];

    try {
      for (let i = 0; i < videoFiles.length; i++) {
        const file = videoFiles[i];
        const res = await uploadDemoVideoFile(file, {
          onProgress: (pct) => {
            const overall = Math.min(
              99,
              Math.max(
                5,
                Math.round(((i + pct / 100) / videoFiles.length) * 100)
              )
            );
            setUploadingVideoProgress(overall);
          },
        });
        uploaded.push({
          url: res.url,
          label: res.fileName || `Video demo #${i + 1}`,
          width: res.width,
          height: res.height,
        });
      }

      if (uploaded.length === 0) return;

      const hadNoMediaBefore = orderedStripItems.length === 0;
      const firstVid = uploaded[0];

      if (onPersistNewImages) {
        setSavingDemoImages(true);
        try {
          await onPersistNewImages(
            uploaded.map((u) => ({ url: u.url, label: u.label }))
          );
        } finally {
          setSavingDemoImages(false);
        }
      } else {
        const newDraftEntries: DraftDemoImageItem[] = uploaded.map((u) => ({
          key: createDraftKey("vid"),
          url: u.url,
          label: u.label,
        }));
        setDraftItemsList((prev) => [...prev, ...newDraftEntries]);
        if (onUnifiedOrderKeysChange) {
          const currentKeys = orderedStripItems.map((it) => it.key);
          onUnifiedOrderKeysChange([
            ...currentKeys,
            ...newDraftEntries.map((d) => `draft:${d.key}`),
          ]);
        }
      }

      if (hadNoMediaBefore && effectiveLayout === "SINGLE_SQUARE") {
        if (firstVid.height && firstVid.width && firstVid.height > firstVid.width) {
          handleChangeLayout("REELS_VERTICAL");
        } else if (
          firstVid.width &&
          firstVid.height &&
          firstVid.width > firstVid.height
        ) {
          handleChangeLayout("SINGLE_LANDSCAPE");
        }
      }
    } catch (err) {
      setVideoUploadError(
        err instanceof Error ? err.message : "Không thể tải video demo lên."
      );
    } finally {
      setUploadingVideoProgress(null);
    }
  }

  async function handleAddImageUrl() {
    const rawCleaned = extraUrlInput.trim();
    if (!rawCleaned) return;
    const driveId = extractGoogleDriveFileId(rawCleaned);
    const shouldMarkDriveVideo = Boolean(
      driveId && (urlAsDriveVideo || isGoogleDriveVideoUrl(rawCleaned))
    );
    const cleaned = shouldMarkDriveVideo
      ? markGoogleDriveVideoUrl(rawCleaned)
      : rawCleaned;
    setExtraUrlInput("");
    setUrlAsDriveVideo(false);
    setShowUrlAdd(false);

    const urlLabel = (() => {
      if (shouldMarkDriveVideo) {
        return "Video Google Drive";
      }
      try {
        const parsed = new URL(cleaned);
        const tail = parsed.pathname.split("/").filter(Boolean).pop();
        if (tail && tail.length <= 40 && /\.[a-z0-9]{2,5}$/i.test(tail)) {
          return decodeURIComponent(tail);
        }
      } catch {
        // ignore URL parse error
      }
      return isVideoMediaUrl(cleaned)
        ? "Video demo bài viết"
        : "Ảnh / Thành phẩm bài viết";
    })();

    const hadNoMediaBefore = previewMedia.length === 0;
    if (onPersistNewImages) {
      setSavingDemoImages(true);
      try {
        await onPersistNewImages([{ url: cleaned, label: urlLabel }]);
        if (!shouldMarkDriveVideo) {
          autoUpgradeLayoutForCount(previewMedia.length + 1);
        } else if (hadNoMediaBefore && effectiveLayout === "SINGLE_SQUARE") {
          handleChangeLayout("SINGLE_LANDSCAPE");
        }
      } finally {
        setSavingDemoImages(false);
      }
      return;
    }

    if (activeDraftItems.some((d) => d.url === cleaned)) return;
    const newEntry: DraftDemoImageItem = {
      key: createDraftKey(shouldMarkDriveVideo ? "vid" : "url"),
      url: cleaned,
      label: urlLabel,
    };
    setDraftItemsList((prev) => [...prev, newEntry]);
    if (onUnifiedOrderKeysChange) {
      const currentKeys = orderedStripItems.map((it) => it.key);
      onUnifiedOrderKeysChange([...currentKeys, `draft:${newEntry.key}`]);
    }
    if (!shouldMarkDriveVideo) {
      autoUpgradeLayoutForCount(previewMedia.length + 1);
    } else if (hadNoMediaBefore && effectiveLayout === "SINGLE_SQUARE") {
      handleChangeLayout("SINGLE_LANDSCAPE");
    }
  }

  const safeCaption = caption.trim();
  const lines = safeCaption.split("\n");
  const firstHook = lines[0]?.trim() || "";
  const hasHashtag = /#[\w\u00C0-\u024F_]+/i.test(safeCaption);
  const hasCtaOrLink =
    /inbox|comment|bình luận|nhắn tin|link|đăng ký|mua|http/i.test(safeCaption);

  const imageCount = orderedStripItems.filter(
    (it) => it.mediaType === "IMAGE"
  ).length;
  const videoCount = orderedStripItems.filter(
    (it) => it.mediaType === "VIDEO"
  ).length;

  const mockupData: SocialMockupData = {
    pageName: pageName || "Meta Ecom",
    pageColor,
    title,
    caption: safeCaption,
    description,
    layout: effectiveLayout,
    respectExplicitLayout: true,
    postFormat,
    timeLabel: "Vừa xong",
    mediaUrls: previewMedia,
    isVideo:
      videoCount > 0 ||
      effectiveLayout === "REELS_VERTICAL" ||
      (postFormat || "").toLowerCase().includes("video") ||
      (postFormat || "").toLowerCase().includes("reel"),
    seedKey: `${pageName}-${title || "draft"}`,
  };

  const isVerticalMockup =
    selectedPlatform === "TIKTOK" ||
    (selectedPlatform === "INSTAGRAM" &&
      (igVariant === "REELS" || igVariant === "STORY"));

  return (
    <div className="rounded-2xl border border-[#E6DDD2] bg-[#FAF6F1] p-3.5 space-y-3">
      {/* Thanh chuyển 4 nền tảng chuẩn editorial */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#EFE8DF] p-1 border border-[#E6DDD2]">
        {PREVIEW_PLATFORMS.map((pt) => {
          const active = selectedPlatform === pt.id;
          return (
            <button
              key={pt.id}
              type="button"
              onClick={() => setSelectedPlatform(pt.id)}
              className={`rounded-lg py-1.5 px-2 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                active
                  ? "bg-white text-[#1E1611] shadow-xs"
                  : "text-[#6D5A4B] hover:text-[#1E1611]"
              }`}
            >
              <span className="font-black opacity-85">{pt.icon}</span>
              <span className="truncate">{pt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Thanh công cụ ảnh & video demo + tùy chọn kiểu hiển thị */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <label
            title="Chọn nhiều ảnh cùng lúc — hệ thống tự xếp theo tên file tăng dần (1, 2, 3... 10)"
            className="inline-flex items-center gap-1 rounded-lg border border-[#DECBB8] bg-white hover:bg-[#F5ECE2] px-2 py-1 text-[11px] font-bold text-[#8A4624] cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            {savingDemoImages
              ? "Đang lưu..."
              : `Ảnh demo (${imageCount})`}
            <input
              type="file"
              multiple
              accept="image/*"
              data-testid="preview-upload-image-input"
              disabled={savingDemoImages || uploadingVideoProgress !== null}
              className="hidden"
              onChange={(e) => {
                void handleSelectDemoFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          <label
            title="Tải Video Demo trực tiếp từ máy (MP4, WebM, MOV • tối đa 2GB qua Vercel Blob, hoặc dán link Google Drive ở nút '+ URL')"
            className={`inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white hover:bg-violet-50 px-2 py-1 text-[11px] font-bold text-violet-800 cursor-pointer ${
              uploadingVideoProgress !== null ? "opacity-75 pointer-events-none" : ""
            }`}
          >
            {uploadingVideoProgress !== null ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-600" />
                <span>Tải video {uploadingVideoProgress}%</span>
              </>
            ) : (
              <>
                <Film className="w-3.5 h-3.5 text-violet-600" />
                <span>
                  Video demo{videoCount > 0 ? ` (${videoCount})` : ""}
                </span>
              </>
            )}
            <input
              type="file"
              multiple
              accept="video/mp4,video/webm,video/quicktime,video/*"
              data-testid="preview-upload-video-input"
              disabled={savingDemoImages || uploadingVideoProgress !== null}
              className="hidden"
              onChange={(e) => {
                void handleSelectDemoVideos(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          <button
            type="button"
            data-testid="preview-toggle-url-btn"
            onClick={() => setShowUrlAdd((v) => !v)}
            title="Dán link ảnh, link .mp4 hoặc link Video Google Drive (phát trực tiếp không giới hạn dung lượng)"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4D8CA] bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
          >
            <Link2 className="w-3 h-3" />
            + URL / Drive
          </button>

          {selectedPlatform === "INSTAGRAM" && (
            <div className="inline-flex rounded-lg bg-white border border-[#E4D8CA] p-0.5 text-[11px] font-bold">
              {(
                [
                  ["FEED", "Feed"],
                  ["REELS", "Reels"],
                  ["STORY", "Story"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setIgVariant(v)}
                  className={`px-2 py-0.5 rounded cursor-pointer transition ${
                    igVariant === v
                      ? "bg-[#1E1611] text-[#FAF6F1]"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {!isVerticalMockup && (
          <div className="inline-flex rounded-lg bg-white border border-[#E4D8CA] p-0.5">
            <button
              type="button"
              onClick={() => setDevice("MOBILE")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                device === "MOBILE"
                  ? "bg-[#1E1611] text-white"
                  : "text-slate-600"
              }`}
            >
              <Smartphone className="w-3 h-3" />
              Mobile
            </button>
            <button
              type="button"
              onClick={() => setDevice("DESKTOP")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                device === "DESKTOP"
                  ? "bg-[#1E1611] text-white"
                  : "text-slate-600"
              }`}
            >
              <Monitor className="w-3 h-3" />
              PC
            </button>
          </div>
        )}
      </div>

      {(selectedPlatform === "FACEBOOK" ||
        (selectedPlatform === "INSTAGRAM" && igVariant === "FEED")) &&
        !hideLayoutSelector && (
          <FbLayoutSelector
            value={effectiveLayout}
            onChange={handleChangeLayout}
            commitOnApply={Boolean(onChangeLayout)}
            compact
            selectClassName="w-full rounded-lg border border-[#E4D8CA] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
          />
        )}

      {videoUploadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 flex items-center justify-between gap-2">
          <span>{videoUploadError}</span>
          <button
            type="button"
            onClick={() => setVideoUploadError(null)}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showUrlAdd && (
        <div className="space-y-1.5 rounded-xl border border-[#E6DDD2] bg-white/90 p-2">
          <div className="flex gap-1.5">
            <input
              type="url"
              data-testid="preview-url-input"
              value={extraUrlInput}
              onChange={(e) => {
                const nextVal = e.target.value;
                setExtraUrlInput(nextVal);
                if (
                  extractGoogleDriveFileId(nextVal) &&
                  (selectedPlatform === "TIKTOK" ||
                    effectiveLayout === "REELS_VERTICAL" ||
                    (postFormat || "").toLowerCase().includes("video") ||
                    (postFormat || "").toLowerCase().includes("reel"))
                ) {
                  setUrlAsDriveVideo(true);
                }
              }}
              placeholder="Dán link ảnh, .mp4 hoặc link Video Google Drive..."
              className="flex-1 rounded-lg border border-[#DECBB8] bg-white px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              data-testid="preview-url-add-submit"
              disabled={savingDemoImages}
              onClick={() => void handleAddImageUrl()}
              className="rounded-lg bg-[#A65D37] hover:bg-[#8E4D2B] disabled:opacity-60 text-white px-3 py-1.5 text-xs font-bold cursor-pointer shrink-0"
            >
              {savingDemoImages ? "Đang lưu..." : "Thêm"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <label
              data-testid="preview-url-as-video-toggle"
              className="inline-flex items-center gap-1.5 font-bold text-violet-800 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={urlAsDriveVideo}
                onChange={(e) => setUrlAsDriveVideo(e.target.checked)}
                className="rounded border-violet-300 text-violet-600 focus:ring-violet-500"
              />
              <span>🎬 Phát trực tiếp dạng Video Google Drive (không giới hạn dung lượng)</span>
            </label>
          </div>
        </div>
      )}

      {/* Dải ảnh thu nhỏ hợp nhất: đánh số #1, #2, #3... + kéo thả + nút ◀ ▶ + sắp tên A→Z */}
      {orderedStripItems.length > 0 && (
        <div className="rounded-xl border border-[#E6DDD2] bg-white/85 px-2.5 py-2 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
            <div className="flex items-center gap-1.5 text-[#6D5A4B] font-semibold">
              <GripVertical className="w-3 h-3 text-[#A65D37] shrink-0" />
              <span>
                Thứ tự {videoCount > 0 ? "ảnh & video" : "ảnh"} (
                {orderedStripItems.length})
                {canReorder
                  ? " • Kéo thả hoặc bấm ◀ ▶ để đổi vị trí"
                  : " • Up nhiều file sẽ tự xếp theo tên tăng dần"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {reorderingAssets && (
                <span className="text-[10px] font-bold text-[#A65D37]">
                  Đang lưu thứ tự...
                </span>
              )}
              {canReorder && (
                <button
                  type="button"
                  disabled={reorderingAssets}
                  onClick={handleSortByNameAscending}
                  title="Tự động sắp xếp lại toàn bộ ảnh theo tên file tăng dần (1, 2, 3... 10)"
                  className="inline-flex items-center gap-1 rounded-md border border-[#DECBB8] bg-[#FAF6F1] hover:bg-[#F3E8DC] disabled:opacity-50 px-1.5 py-0.5 text-[10px] font-bold text-[#7D4524] cursor-pointer transition"
                >
                  <ArrowUpDown className="w-2.5 h-2.5" />
                  Tên A→Z
                </button>
              )}
            </div>
          </div>

          <div
            data-testid="preview-sortable-strip"
            className="flex items-stretch gap-2 overflow-x-auto pb-1 pt-1 px-0.5"
          >
            {orderedStripItems.map((item, i) => {
              const isDragging = draggingKey === item.key;
              const isDragOver =
                dragOverKey === item.key && draggingKey !== item.key;
              const canRemove =
                item.kind === "DRAFT" ||
                (item.kind === "SAVED" && Boolean(onRemoveSavedAsset));
              const isRemoving =
                item.kind === "SAVED" &&
                Boolean(item.assetId) &&
                removingAssetId === item.assetId;
              const shortLabel = shortenFileLabel(item.label);

              return (
                <div
                  key={item.key}
                  data-testid={`preview-strip-item-${i + 1}`}
                  data-asset-label={item.label}
                  draggable={canReorder && !reorderingAssets}
                  onDragStart={(e) => {
                    if (!canReorder || reorderingAssets) return;
                    setDraggingKey(item.key);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", item.key);
                  }}
                  onDragOver={(e) => {
                    if (!canReorder || !draggingKey || draggingKey === item.key) {
                      return;
                    }
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverKey !== item.key) {
                      setDragOverKey(item.key);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverKey === item.key) {
                      setDragOverKey(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceKey =
                      draggingKey || e.dataTransfer.getData("text/plain");
                    setDraggingKey(null);
                    setDragOverKey(null);
                    if (!sourceKey || sourceKey === item.key) return;
                    const fromIdx = orderedStripItems.findIndex(
                      (x) => x.key === sourceKey
                    );
                    if (fromIdx >= 0 && fromIdx !== i) {
                      handleMoveItem(fromIdx, i);
                    }
                  }}
                  onDragEnd={() => {
                    setDraggingKey(null);
                    setDragOverKey(null);
                  }}
                  title={`#${i + 1} • ${item.label}${
                    canReorder ? " (Kéo thả để đổi vị trí)" : ""
                  }`}
                  className={`relative w-[72px] shrink-0 rounded-xl border p-1 transition select-none ${
                    canReorder
                      ? "cursor-grab active:cursor-grabbing"
                      : ""
                  } ${
                    isDragOver
                      ? "border-[#A65D37] bg-[#F5ECE2] ring-2 ring-[#A65D37]/60 scale-[1.03]"
                      : item.kind === "DRAFT"
                        ? "border-amber-300 bg-amber-50/60"
                        : "border-[#E4D8CA] bg-white"
                  } ${isDragging ? "opacity-45" : ""} ${
                    isRemoving ? "opacity-50 pointer-events-none" : ""
                  }`}
                >
                  {/* Huy hiệu số thứ tự #1, #2, #3... */}
                  <span
                    className={`absolute -top-1.5 -left-1.5 z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black flex items-center justify-center shadow-xs ${
                      i === 0
                        ? "bg-[#1E1611] text-amber-300"
                        : "bg-white text-[#1E1611] border border-[#DECBB8]"
                    }`}
                  >
                    {i + 1}
                  </span>

                  {/* Nút gỡ ảnh */}
                  {canRemove && (
                    <button
                      type="button"
                      disabled={isRemoving}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleRemoveStripItem(item);
                      }}
                      className="absolute -top-1.5 -right-1.5 z-10 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center cursor-pointer shadow-xs"
                      title={`Gỡ ảnh #${i + 1}`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}

                  {/* Ảnh / Video thu nhỏ — bấm để phóng to */}
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(i)}
                    title={`Bấm để phóng to #${i + 1} (${item.label})`}
                    className="relative block w-full rounded-lg overflow-hidden cursor-zoom-in bg-slate-900"
                  >
                    {item.mediaType === "VIDEO" ? (
                      (() => {
                        const gdriveId = isGoogleDriveVideoUrl(item.previewUrl)
                          ? extractGoogleDriveFileId(item.previewUrl)
                          : null;
                        return (
                          <>
                            {gdriveId ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={buildGoogleDriveThumbnailUrl(gdriveId, 320)}
                                alt={item.label || `Video Drive ${i + 1}`}
                                draggable={false}
                                className="w-full h-[50px] object-cover opacity-90 bg-slate-900"
                              />
                            ) : (
                              <video
                                src={item.previewUrl}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-[50px] object-cover opacity-90"
                              />
                            )}
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                              <span className="w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center">
                                <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                              </span>
                            </span>
                            {gdriveId && (
                              <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-violet-600/90 px-1 text-[8px] font-black text-white leading-tight">
                                Drive
                              </span>
                            )}
                          </>
                        );
                      })()
                    ) : (
                      <Image
                        src={item.previewUrl}
                        alt={item.label || `Demo ${i + 1}`}
                        width={64}
                        height={52}
                        unoptimized
                        draggable={false}
                        className="w-full h-[50px] object-cover hover:opacity-90 transition bg-slate-100"
                      />
                    )}
                  </button>

                  {/* Tên file + nút dịch trái/phải */}
                  <div className="mt-1 flex items-center justify-between gap-0.5">
                    {canReorder ? (
                      <button
                        type="button"
                        disabled={i === 0 || reorderingAssets}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveItem(i, i - 1);
                        }}
                        title="Đưa ảnh sang trái (lên trước)"
                        aria-label={`Đưa ảnh ${i + 1} sang trái`}
                        className="w-4 h-4 rounded hover:bg-[#EFE4D7] disabled:opacity-25 text-[#6D5A4B] flex items-center justify-center cursor-pointer disabled:cursor-default shrink-0"
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                    ) : null}

                    <span className="flex-1 min-w-0 text-center text-[9.5px] font-semibold text-slate-600 truncate">
                      {shortLabel}
                    </span>

                    {canReorder ? (
                      <button
                        type="button"
                        disabled={
                          i === orderedStripItems.length - 1 || reorderingAssets
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveItem(i, i + 1);
                        }}
                        title="Đưa ảnh sang phải (ra sau)"
                        aria-label={`Đưa ảnh ${i + 1} sang phải`}
                        className="w-4 h-4 rounded hover:bg-[#EFE4D7] disabled:opacity-25 text-[#6D5A4B] flex items-center justify-center cursor-pointer disabled:cursor-default shrink-0"
                      >
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          {activeDraftItems.length > 0 && !onPersistNewImages && (
            <p className="text-[10.5px] font-medium text-[#8A4624]">
              ✨ {activeDraftItems.length} media mới thêm (viền vàng) sẽ tự động lưu đúng thứ tự #1→#{orderedStripItems.length} &amp; đồng bộ sang phần Output Check khi bấm{" "}
              <strong>Lưu tạm</strong>, <strong>Lưu thay đổi</strong> hoặc <strong>Gửi Leader duyệt</strong>.
            </p>
          )}
        </div>
      )}

      {/* Khung Demo Bài Đăng Đa Nền Tảng */}
      <MockupLightboxProvider
        onOpenImage={(src) => {
          const foundIdx = previewMedia.indexOf(src);
          setLightboxIndex(foundIdx >= 0 ? foundIdx : 0);
        }}
      >
        <div
          className={`mx-auto transition-all ${
            isVerticalMockup
              ? "max-w-[290px]"
              : device === "MOBILE"
                ? "max-w-[350px]"
                : "max-w-[500px]"
          }`}
        >
          {selectedPlatform === "FACEBOOK" && (
            <FacebookMockupCard
              data={mockupData}
              compactCaption={device === "MOBILE"}
            />
          )}
          {selectedPlatform === "INSTAGRAM" && (
            <InstagramMockupCard data={mockupData} variant={igVariant} />
          )}
          {selectedPlatform === "TIKTOK" && <TikTokMockupCard data={mockupData} />}
          {selectedPlatform === "THREADS" && (
            <ThreadsMockupCard data={mockupData} />
          )}
        </div>
      </MockupLightboxProvider>

      {previewMedia.length > 0 && (
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7D563A] hover:text-[#4E311C] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            Bấm để xem phóng to ({previewMedia.length}{" "}
            {videoCount > 0 && imageCount === 0
              ? "video"
              : videoCount > 0
                ? "ảnh & video"
                : "ảnh"}
            )
          </button>
        </div>
      )}

      <DemoImageLightbox
        images={previewMedia}
        activeIndex={lightboxIndex}
        title={title || pageName}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={(nextIdx) => setLightboxIndex(nextIdx)}
      />

      {attachedUrls.length > 0 && (() => {
        const firstExternal = attachedUrls.find((u) => /^https?:\/\//i.test(u));
        return (
          <div className="rounded-xl px-3 py-1.5 bg-white/80 border border-[#E6DDD2] text-[11px] text-[#7D563A] truncate">
            📎 {attachedUrls.length} ảnh / file đính kèm
            {firstExternal ? (
              <>
                :{" "}
                <a
                  href={firstExternal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold"
                >
                  {firstExternal}
                </a>
              </>
            ) : (
              " (đã đồng bộ)"
            )}
          </div>
        );
      })()}

      {/* Checklist tối ưu bài đăng */}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold border ${
            firstHook.length >= 10 && firstHook.length <= 125
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-amber-50 text-amber-800 border-amber-200"
          }`}
        >
          {firstHook.length >= 10 && firstHook.length <= 125 ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertCircle className="w-3 h-3" />
          )}
          Hook dòng 1 ({firstHook.length} ký tự
          {firstHook.length > 125 ? " — dễ bị cắt 'Xem thêm'" : " — vừa đẹp"})
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold border ${
            hasCtaOrLink
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-white text-slate-600 border-slate-200"
          }`}
        >
          {hasCtaOrLink ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertCircle className="w-3 h-3" />
          )}
          {hasCtaOrLink ? "Có CTA kêu gọi" : "Chưa thấy CTA"}
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold border ${
            hasHashtag
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-white text-slate-600 border-slate-200"
          }`}
        >
          {hasHashtag ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertCircle className="w-3 h-3" />
          )}
          {hasHashtag ? "Đã gắn #Hashtag" : "Thiếu #Hashtag"}
        </span>
      </div>
    </div>
  );
}
