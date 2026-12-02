"use client";

import { ExternalLink, Film, Image as ImageIcon } from "lucide-react";
import {
  VIDEO_ORDER_KIND_META,
  getItemVideoOrderKind,
  hasStructuredImageBrief,
  type MediaBriefItem,
} from "@/lib/media-brief";

interface ImageBriefItemViewerProps {
  item: MediaBriefItem;
  index: number;
  isVideo?: boolean;
}

export function ImageBriefItemViewer({
  item: it,
  index,
  isVideo = false,
}: ImageBriefItemViewerProps) {
  const structured = hasStructuredImageBrief(it);
  const vKind = isVideo ? getItemVideoOrderKind(it) : null;

  return (
    <div
      data-testid={`brief-viewer-item-${index + 1}`}
      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
          {isVideo ? (
            <Film className="w-3.5 h-3.5 text-violet-600" />
          ) : (
            <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
          )}
          {isVideo ? `Video ${index + 1}` : `Ảnh ${index + 1}`}
          {vKind ? ` • ${VIDEO_ORDER_KIND_META[vKind].shortLabel}` : ""}
        </span>
        <span className="rounded-full bg-sky-50 border border-sky-200 text-sky-800 px-2 py-0.5 text-[11px] font-bold">
          Kích thước: {it.ratio}
        </span>
      </div>

      {structured && (
        <div className="space-y-1.5">
          {(it.mainText?.trim() || it.subText?.trim()) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {it.mainText?.trim() && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Text chính
                  </div>
                  <div className="font-bold text-slate-900 whitespace-pre-line mt-0.5">
                    {it.mainText}
                  </div>
                </div>
              )}
              {it.subText?.trim() && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Text phụ
                  </div>
                  <div className="text-slate-700 whitespace-pre-line mt-0.5">
                    {it.subText}
                  </div>
                </div>
              )}
            </div>
          )}

          {it.illustration?.trim() && (
            <div className="rounded-lg bg-blue-50/50 border border-blue-200/70 px-2.5 py-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Hình ảnh minh họa
              </div>
              <div className="text-slate-700 whitespace-pre-line mt-0.5">
                {it.illustration}
              </div>
            </div>
          )}
        </div>
      )}

      {it.content?.trim() && (
        <p className="text-slate-700 whitespace-pre-line leading-relaxed">
          {it.content}
        </p>
      )}

      {(it.sampleUrl?.trim() || it.note?.trim()) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1.5 border-t border-slate-100 text-[11px]">
          {it.sampleUrl?.trim() && (
            <div className="min-w-0">
              <span className="font-semibold text-slate-500">Ref: </span>
              {/^https?:\/\//i.test(it.sampleUrl) ? (
                <a
                  href={it.sampleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1 break-all"
                >
                  {it.sampleUrl}
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ) : (
                <span className="text-slate-700">{it.sampleUrl}</span>
              )}
            </div>
          )}
          {it.note?.trim() && (
            <div className="text-slate-600">
              <span className="font-semibold text-slate-500">Note: </span>
              {it.note}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
