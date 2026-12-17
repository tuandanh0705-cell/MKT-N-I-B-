"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  Link2,
  Play,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import { ASSET_KIND_LABEL } from "@/lib/constants";
import {
  buildGoogleDrivePreviewEmbedUrl,
  buildGoogleDriveViewUrl,
  buildUploadedVideoAssetDownloadPath,
  extractGoogleDriveFileId,
  extractUploadedVideoAssetId,
  isGoogleDriveVideoUrl,
  isInlineUploadedMedia,
  isVideoMediaUrl,
} from "@/lib/inline-media";
import {
  extractAssetPreviewImageUrl,
  getAssetDomainLabel,
} from "@/lib/output-helpers";
import type { AssetKind } from "@/generated/prisma/client";

export interface GalleryAssetItem {
  id: string;
  kind: AssetKind;
  label: string;
  url: string;
  /** Nhãn phụ ví dụ: "Từ bài gốc [INP-01]" hoặc "Người order gửi" */
  sourceTag?: string;
  /** Tên người tải lên (nếu có) */
  uploaderName?: string;
  /** Cho phép gỡ tệp này không */
  removable?: boolean;
}

interface AssetPreviewGalleryProps {
  items: GalleryAssetItem[];
  emptyText?: string;
  compact?: boolean;
  onRemove?: (assetId: string) => void;
  removing?: boolean;
  testIdPrefix?: string;
}

/**
 * Nén ảnh tải lên phía trình duyệt trước khi gửi API (giữ rõ nét <= 1400px,
 * dung lượng nhẹ để lưu an toàn trong giới hạn inline media <= 650KB).
 */
export function compressImageFileForUpload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = document.createElement("img");
      img.onerror = () => reject(new Error("invalid image"));
      img.onload = () => {
        const maxDim = 1400;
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
        let dataUrl = canvas.toDataURL("image/jpeg", 0.84);
        if (dataUrl.length > 600_000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.7);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function getKindBadgeStyle(kind: AssetKind): string {
  switch (kind) {
    case "FINAL":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "DEMO":
      return "bg-amber-100 text-amber-900 border-amber-200";
    case "PUBLISHED_LINK":
      return "bg-sky-100 text-sky-800 border-sky-200";
    case "BRIEF_REF":
    default:
      return "bg-indigo-100 text-indigo-800 border-indigo-200";
  }
}

export function AssetPreviewGallery({
  items,
  emptyText,
  compact = false,
  onRemove,
  removing = false,
  testIdPrefix = "asset-gallery",
}: AssetPreviewGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [drivePlayerByFileId, setDrivePlayerByFileId] = useState<
    Record<string, boolean>
  >({});

  const imageItems: Array<GalleryAssetItem & { previewUrl: string }> = [];
  const videoItems: GalleryAssetItem[] = [];
  const linkItems: GalleryAssetItem[] = [];

  for (const item of items) {
    if (isVideoMediaUrl(item.url)) {
      videoItems.push(item);
      continue;
    }
    const previewUrl = extractAssetPreviewImageUrl(item.url);
    if (previewUrl) {
      imageItems.push({ ...item, previewUrl });
    } else {
      linkItems.push(item);
    }
  }

  const activeLightboxItem =
    lightboxIndex !== null && imageItems[lightboxIndex]
      ? imageItems[lightboxIndex]
      : null;

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowRight" && imageItems.length > 1) {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % imageItems.length
        );
      } else if (e.key === "ArrowLeft" && imageItems.length > 1) {
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + imageItems.length) % imageItems.length
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, imageItems.length]);

  if (items.length === 0) {
    return emptyText ? (
      <p className="text-xs text-slate-400 italic">{emptyText}</p>
    ) : null;
  }

  return (
    <div data-testid={testIdPrefix} className="space-y-2.5">
      {/* 1. Lưới ảnh xem trước trực quan + bấm phóng to Lightbox */}
      {imageItems.length > 0 && (
        <div
          className={`grid gap-2.5 ${
            compact
              ? "grid-cols-2 sm:grid-cols-3"
              : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
          }`}
        >
          {imageItems.map((item, idx) => {
            const isInline = isInlineUploadedMedia(item.url);
            const openUrl = item.url;
            return (
              <div
                key={item.id}
                data-testid={`${testIdPrefix}-img-${idx + 1}`}
                className="group relative rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs hover:border-blue-300 hover:shadow-sm transition flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  title={`Bấm để xem phóng to: ${item.label}`}
                  className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden cursor-zoom-in block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.previewUrl}
                    alt={item.label}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                  <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/25 transition flex items-center justify-center">
                    <span className="opacity-0 group-hover:opacity-100 transition rounded-full bg-white/95 text-slate-900 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 shadow-md">
                      <ZoomIn className="w-3.5 h-3.5 text-blue-600" />
                      Xem lớn
                    </span>
                  </div>
                  {item.sourceTag && (
                    <span className="absolute top-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-slate-900/80 backdrop-blur-xs text-white px-2 py-0.5 text-[10px] font-bold shadow-xs">
                      {item.sourceTag}
                    </span>
                  )}
                </button>

                <div className="p-2 flex items-start justify-between gap-1.5 bg-white">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span
                        className={`rounded border px-1.5 py-0.2 text-[9.5px] font-extrabold ${getKindBadgeStyle(item.kind)}`}
                      >
                        {item.kind === "BRIEF_REF"
                          ? "Demo / Ref"
                          : ASSET_KIND_LABEL[item.kind] || item.kind}
                      </span>
                      {item.uploaderName && (
                        <span className="text-[10px] text-slate-400 truncate">
                          • {item.uploaderName}
                        </span>
                      )}
                    </div>
                    <div
                      className="text-[11px] font-bold text-slate-800 truncate"
                      title={item.label}
                    >
                      {item.label}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <a
                      href={openUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={isInline ? `${item.label || "demo"}.jpg` : undefined}
                      title={isInline ? "Mở / tải ảnh gốc" : "Mở link gốc"}
                      className="p-1 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                    >
                      {isInline ? (
                        <Download className="w-3.5 h-3.5" />
                      ) : (
                        <ExternalLink className="w-3.5 h-3.5" />
                      )}
                    </a>
                    {item.removable && onRemove && (
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => onRemove(item.id)}
                        title="Gỡ ảnh này"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 1b. Lưới Video Demo trực tiếp */}
      {videoItems.length > 0 && (
        <div
          className={`grid gap-2.5 ${
            compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2"
          }`}
        >
          {videoItems.map((item, idx) => {
            const vidId = extractUploadedVideoAssetId(item.url);
            const gdriveId = isGoogleDriveVideoUrl(item.url)
              ? extractGoogleDriveFileId(item.url)
              : null;
            const downloadHref = vidId
              ? buildUploadedVideoAssetDownloadPath(vidId)
              : gdriveId
                ? buildGoogleDriveViewUrl(gdriveId)
                : item.url;
            return (
              <div
                key={item.id}
                data-testid={`${testIdPrefix}-video-${idx + 1}`}
                className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs flex flex-col"
              >
                <div className="relative bg-slate-950">
                  {gdriveId ? (
                    <iframe
                      src={buildGoogleDrivePreviewEmbedUrl(gdriveId)}
                      title={item.label || "Video Google Drive"}
                      allow="autoplay; fullscreen"
                      allowFullScreen
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-full aspect-video max-h-56 bg-black border-0 block"
                    />
                  ) : (
                    <video
                      src={item.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-56 bg-black block"
                    />
                  )}
                  {item.sourceTag && (
                    <span className="pointer-events-none absolute top-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-slate-900/80 backdrop-blur-xs text-white px-2 py-0.5 text-[10px] font-bold shadow-xs">
                      {item.sourceTag}
                    </span>
                  )}
                </div>

                <div className="p-2 flex items-start justify-between gap-1.5 bg-white">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="rounded border border-violet-200 bg-violet-50 text-violet-800 px-1.5 py-0.2 text-[9.5px] font-extrabold inline-flex items-center gap-0.5">
                        <Film className="w-2.5 h-2.5" />
                        {gdriveId ? "Video Drive" : "Video"}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.2 text-[9.5px] font-extrabold ${getKindBadgeStyle(item.kind)}`}
                      >
                        {item.kind === "BRIEF_REF"
                          ? "Demo / Ref"
                          : ASSET_KIND_LABEL[item.kind] || item.kind}
                      </span>
                      {item.uploaderName && (
                        <span className="text-[10px] text-slate-400 truncate">
                          • {item.uploaderName}
                        </span>
                      )}
                    </div>
                    <div
                      className="text-[11px] font-bold text-slate-800 truncate"
                      title={item.label}
                    >
                      {item.label}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <a
                      href={downloadHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={!gdriveId}
                      title={gdriveId ? "Mở trên Google Drive" : "Tải video demo về máy"}
                      className="p-1 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                    >
                      {gdriveId ? (
                        <ExternalLink className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                    </a>
                    {item.removable && onRemove && (
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => onRemove(item.id)}
                        title="Gỡ video này"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2. Danh sách Link ngoài (Google Drive, Canva, Figma, Video...) */}
      {linkItems.length > 0 && (
        <div className="space-y-1.5">
          {linkItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs hover:border-blue-300 transition"
            >
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 flex items-center gap-2 hover:text-blue-700"
              >
                <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 inline-flex items-center justify-center shrink-0">
                  <Link2 className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] font-bold ${getKindBadgeStyle(item.kind)}`}
                    >
                      {ASSET_KIND_LABEL[item.kind] || item.kind}
                    </span>
                    <span className="font-bold text-slate-800 truncate">
                      {item.label}
                    </span>
                    <span className="rounded-full bg-slate-100 text-slate-500 px-1.5 py-0.2 text-[10px] font-semibold">
                      {getAssetDomainLabel(item.url)}
                    </span>
                    {item.sourceTag && (
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 px-1.5 py-0.2 text-[10px] font-bold">
                        {item.sourceTag}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {item.url}
                  </div>
                </div>
              </a>

              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Mở link ở tab mới"
                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {item.removable && onRemove && (
                  <button
                    type="button"
                    disabled={removing}
                    onClick={() => onRemove(item.id)}
                    title="Gỡ link này"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. Lightbox phóng to ảnh toàn màn hình */}
      {activeLightboxItem &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-testid="asset-preview-lightbox"
            className="fixed inset-0 z-[160] bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-6"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setLightboxIndex(null);
            }}
          >
            {/* Header bar */}
            <div className="w-full max-w-5xl flex items-center justify-between gap-3 text-white mb-3">
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-extrabold">
                  {(lightboxIndex ?? 0) + 1} / {imageItems.length}
                </span>
                {activeLightboxItem.sourceTag && (
                  <span className="rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-xs font-extrabold">
                    {activeLightboxItem.sourceTag}
                  </span>
                )}
                <span className="text-sm font-bold truncate">
                  {activeLightboxItem.label}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(() => {
                  const lbDriveId = extractGoogleDriveFileId(activeLightboxItem.url);
                  if (!lbDriveId) return null;
                  const playingDrive = Boolean(drivePlayerByFileId[lbDriveId]);
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        setDrivePlayerByFileId((prev) => ({
                          ...prev,
                          [lbDriveId]: !prev[lbDriveId],
                        }))
                      }
                      className="rounded-xl bg-violet-500/85 hover:bg-violet-500 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {playingDrive ? "Xem dạng ảnh" : "Phát Video Drive"}
                    </button>
                  );
                })()}
                <a
                  href={activeLightboxItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Mở tab mới
                </a>
                <a
                  href={activeLightboxItem.url}
                  download={`${activeLightboxItem.label || "demo"}.jpg`}
                  className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải ảnh
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Đóng xem ảnh"
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Main image or Google Drive Video container */}
            <div className="relative flex-1 w-full max-w-6xl flex items-center justify-center min-h-0">
              {imageItems.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((prev) =>
                      prev === null
                        ? 0
                        : (prev - 1 + imageItems.length) % imageItems.length
                    )
                  }
                  aria-label="Ảnh trước"
                  className="absolute left-1 sm:left-3 z-10 p-2.5 rounded-full bg-white/15 hover:bg-white/30 text-white cursor-pointer transition"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {(() => {
                const lbDriveId = extractGoogleDriveFileId(activeLightboxItem.url);
                if (lbDriveId && drivePlayerByFileId[lbDriveId]) {
                  return (
                    <iframe
                      key={`gallery-gdrive-${lbDriveId}`}
                      src={buildGoogleDrivePreviewEmbedUrl(lbDriveId)}
                      title={activeLightboxItem.label || "Video Google Drive"}
                      allow="autoplay; fullscreen"
                      allowFullScreen
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-[88vw] max-w-4xl aspect-video max-h-[78vh] rounded-2xl shadow-2xl bg-black border-0"
                    />
                  );
                }
                return (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={activeLightboxItem.previewUrl}
                    alt={activeLightboxItem.label}
                    className="max-h-[80vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl bg-white/5"
                  />
                );
              })()}

              {imageItems.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((prev) =>
                      prev === null ? 0 : (prev + 1) % imageItems.length
                    )
                  }
                  aria-label="Ảnh tiếp theo"
                  className="absolute right-1 sm:right-3 z-10 p-2.5 rounded-full bg-white/15 hover:bg-white/30 text-white cursor-pointer transition"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
