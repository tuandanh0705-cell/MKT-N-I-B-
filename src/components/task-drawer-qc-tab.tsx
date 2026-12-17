"use client";

import { useRef, useState } from "react";
import { Copy, Film, ImagePlus, Link2, Smile } from "lucide-react";
import {
  AssetPreviewGallery,
  compressImageFileForUpload,
  type GalleryAssetItem,
} from "@/components/asset-preview-gallery";
import {
  ContentIconPicker,
  insertTextAtTextareaCursor,
} from "@/components/content-icon-picker";
import { FacebookPostPreview } from "@/components/facebook-post-preview";
import { GeminiQcPanel } from "@/components/gemini-qc-panel";
import { useToast } from "@/components/toast-provider";
import { uploadDemoVideoFile } from "@/lib/asset-video-client";
import {
  extractGoogleDriveFileId,
  isVideoMediaUrl,
  markGoogleDriveVideoUrl,
} from "@/lib/inline-media";
import {
  getTaskPreviewAssets,
  getTaskPreviewMediaUrls,
  splitMediaOrderAssets,
} from "@/lib/output-helpers";
import type {
  GeminiConfigInfo,
  GeminiQcCheckResponse,
} from "@/lib/gemini-shared";
import type { TaskItem } from "@/types/crm";
import type { AssetKind, UserRole } from "@/generated/prisma/client";

interface TaskDrawerQcTabProps {
  task: TaskItem;
  currentUserRole: UserRole;
  linkOnlyOutput?: boolean;
  saving: boolean;
  aiConfig?: GeminiConfigInfo;
  aiResult: GeminiQcCheckResponse | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAiCheck: (customFocus?: string) => void;
  onRunPatch: (
    payload: Record<string, unknown>,
    successToast?: string
  ) => Promise<boolean | void>;
}

export function TaskDrawerQcTab({
  task,
  currentUserRole,
  linkOnlyOutput = false,
  saving,
  aiConfig,
  aiResult,
  aiLoading,
  aiError,
  onRunAiCheck,
  onRunPatch,
}: TaskDrawerQcTabProps) {
  const { showToast } = useToast();

  const [captionDraft, setCaptionDraft] = useState(task.caption || "");
  const [editingCaption, setEditingCaption] = useState(false);
  const [showCaptionIcons, setShowCaptionIcons] = useState(false);
  const captionTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [fbLayoutDraft, setFbLayoutDraft] = useState(
    task.fbPostLayout || "SINGLE_SQUARE"
  );
  const [showFbPreview, setShowFbPreview] = useState(true);
  const [customAiFocus, setCustomAiFocus] = useState("");

  const [assetKind, setAssetKind] = useState<AssetKind>("DEMO");
  const [assetLabel, setAssetLabel] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [markDriveAsVideo, setMarkDriveAsVideo] = useState(
    task.taskType === "MEDIA_VIDEO"
  );
  const [uploadingDemoImg, setUploadingDemoImg] = useState(false);
  const [uploadingDemoVid, setUploadingDemoVid] = useState(false);
  const [demoVidProgress, setDemoVidProgress] = useState<number | null>(null);

  const [prevTask, setPrevTask] = useState(task);
  if (prevTask !== task) {
    setPrevTask(task);
    setCaptionDraft(task.caption || "");
    setFbLayoutDraft(task.fbPostLayout || "SINGLE_SQUARE");
  }

  async function handleUploadDemoImages(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingDemoImg(true);
    try {
      const selected = Array.from(files).slice(0, 6);
      const encoded: Array<{ kind: AssetKind; label: string; url: string }> = [];
      for (const file of selected) {
        if (!file.type.startsWith("image/")) continue;
        const dataUrl = await compressImageFileForUpload(file);
        encoded.push({
          kind: assetKind === "FINAL" ? "FINAL" : assetKind === "BRIEF_REF" ? "BRIEF_REF" : "DEMO",
          label:
            assetLabel.trim() ||
            file.name.replace(/\.[^.]+$/, "").slice(0, 80) ||
            (assetKind === "BRIEF_REF" ? "Ảnh mẫu / Demo người order" : "Ảnh Demo"),
          url: dataUrl,
        });
      }
      if (encoded.length === 0) {
        showToast("Vui lòng chọn tệp ảnh hợp lệ (PNG/JPG/WEBP).", "error");
        return;
      }
      await onRunPatch(
        { newAssets: encoded },
        `Đã tải lên ${encoded.length} ảnh ${
          assetKind === "FINAL"
            ? "Final"
            : assetKind === "BRIEF_REF"
              ? "mẫu / Demo người order"
              : "Demo"
        }!`
      );
      setAssetLabel("");
    } catch {
      showToast("Không tải được ảnh Demo lên. Vui lòng thử ảnh khác.", "error");
    } finally {
      setUploadingDemoImg(false);
    }
  }

  async function handleUploadDemoVideos(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingDemoVid(true);
    setDemoVidProgress(0);
    try {
      const selected = Array.from(files).slice(0, 3);
      const uploaded: Array<{ kind: AssetKind; label: string; url: string }> = [];
      for (let i = 0; i < selected.length; i += 1) {
        const file = selected[i];
        const result = await uploadDemoVideoFile(file, {
          onProgress: (pct) => {
            const overall = Math.round(((i + pct / 100) / selected.length) * 100);
            setDemoVidProgress(overall);
          },
        });
        uploaded.push({
          kind:
            assetKind === "FINAL"
              ? "FINAL"
              : assetKind === "BRIEF_REF"
                ? "BRIEF_REF"
                : "DEMO",
          label:
            assetLabel.trim() ||
            file.name.replace(/\.[^.]+$/, "").slice(0, 80) ||
            (assetKind === "BRIEF_REF"
              ? "Video mẫu / Demo người order"
              : "Video Demo"),
          url: result.url,
        });
      }
      if (uploaded.length === 0) return;
      await onRunPatch(
        { newAssets: uploaded },
        `Đã tải lên ${uploaded.length} video ${
          assetKind === "FINAL"
            ? "Final"
            : assetKind === "BRIEF_REF"
              ? "mẫu / Demo người order"
              : "Demo"
        }!`
      );
      setAssetLabel("");
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Không tải được video Demo lên. Vui lòng thử video khác hoặc dán link Google Drive.",
        "error"
      );
    } finally {
      setUploadingDemoVid(false);
      setDemoVidProgress(null);
    }
  }

  async function handleAddAsset(e: React.FormEvent) {
    e.preventDefault();
    const rawUrl = assetUrl.trim();
    if (!rawUrl) return;
    const isDriveLink = Boolean(extractGoogleDriveFileId(rawUrl));
    const finalUrl =
      isDriveLink && markDriveAsVideo ? markGoogleDriveVideoUrl(rawUrl) : rawUrl;
    const ok = await onRunPatch(
      {
        newAsset: {
          kind: assetKind,
          label:
            assetLabel.trim() ||
            (isDriveLink && markDriveAsVideo ? "Video Google Drive" : undefined),
          url: finalUrl,
        },
      },
      isDriveLink && markDriveAsVideo
        ? "Đã gắn Video Google Drive phát trực tiếp!"
        : "Đã gắn link Drive / Canva mới."
    );
    if (ok !== false) {
      setAssetUrl("");
      setAssetLabel("");
    }
  }

  return (
    <div className="space-y-4">
      {!linkOnlyOutput && (
        <>
          {/* Gemini AI Check QC */}
          <GeminiQcPanel
            currentUserRole={currentUserRole}
            aiConfig={aiConfig}
            aiResult={aiResult}
            aiLoading={aiLoading}
            aiError={aiError}
            customFocus={customAiFocus}
            onChangeCustomFocus={setCustomAiFocus}
            onRunCheck={() => onRunAiCheck(customAiFocus)}
            runButtonLabel={aiResult ? "AI Check lại" : "AI Check Output"}
            onApplySuggestedCaption={(suggested) => {
              setCaptionDraft(suggested);
              setEditingCaption(true);
              showToast("Đã nạp Caption gợi ý vào khung sửa — bấm Lưu Caption để cập nhật!");
            }}
          />

          {/* Caption & Facebook Preview */}
          <div className="rounded-xl border border-slate-200 p-3.5">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Caption bài đăng
          </span>
          <div className="flex items-center gap-3">
            {task.caption && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(task.caption || "");
                  showToast("Đã copy Caption vào bộ nhớ tạm.");
                }}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingCaption((p) => !p)}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              {editingCaption ? "Hủy" : "Sửa Caption"}
            </button>
          </div>
        </div>

        {editingCaption ? (
          <div className="space-y-2 mt-2">
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowCaptionIcons((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                  showCaptionIcons
                    ? "border-amber-400 bg-amber-50 text-amber-800"
                    : "border-amber-200 bg-white hover:bg-amber-50 text-amber-700"
                }`}
              >
                <Smile className="w-3.5 h-3.5" />
                Chèn Icon
              </button>
            </div>
            <ContentIconPicker
              open={showCaptionIcons}
              onClose={() => setShowCaptionIcons(false)}
              onSelectIcon={(icon) =>
                insertTextAtTextareaCursor(
                  captionTextareaRef.current,
                  captionDraft,
                  icon,
                  setCaptionDraft
                )
              }
            />
            <textarea
              ref={captionTextareaRef}
              rows={4}
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              className="w-full rounded-xl border border-slate-200 p-2.5 text-sm focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await onRunPatch({ caption: captionDraft }, "Đã lưu Caption.");
                setShowCaptionIcons(false);
                setEditingCaption(false);
              }}
              className="rounded-lg bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Lưu Caption
            </button>
          </div>
        ) : (
          <p className="text-sm text-slate-700 whitespace-pre-line">
            {task.caption || (
              <span className="text-slate-400 italic">Chưa có caption</span>
            )}
          </p>
        )}

        {(task.platform === "Fanpage" ||
          task.platform === "Group" ||
          editingCaption ||
          Boolean(task.caption)) && (
          <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={() => setShowFbPreview((v) => !v)}
              className="text-xs font-bold text-[#1877F2] hover:underline cursor-pointer"
            >
              {showFbPreview
                ? "Ẩn bố cục bài đăng Facebook"
                : "👁️ Xem trước bố cục bài đăng Facebook"}
            </button>
            {showFbPreview && (() => {
              const drawerPreviewAssets = getTaskPreviewAssets(task);
              const drawerPreviewMediaUrls = getTaskPreviewMediaUrls(task);
              return (
                <FacebookPostPreview
                  pageName={task.publishChannel?.trim() || task.project.name}
                  pageColor={task.project.color}
                  platform={task.platform}
                  postFormat={task.postFormat}
                  description={task.description}
                  caption={editingCaption ? captionDraft : task.caption || ""}
                  layout={fbLayoutDraft}
                  onChangeLayout={(nextLayout) => {
                    setFbLayoutDraft(nextLayout);
                    void onRunPatch(
                      { fbPostLayout: nextLayout },
                      "Đã cập nhật bố cục bài đăng Facebook."
                    );
                  }}
                  savedAssets={drawerPreviewAssets}
                  onPersistNewImages={async (items) => {
                    const cleaned = items
                      .map((item) => ({
                        url: item.url.trim(),
                        label: item.label.trim(),
                      }))
                      .filter((item) => Boolean(item.url));
                    if (cleaned.length === 0) return;
                    await onRunPatch(
                      {
                        newAssets: cleaned.map((item, idx) => ({
                          kind: "DEMO",
                          label:
                            item.label ||
                            (item.url.startsWith("data:image/")
                              ? `Ảnh demo bài viết #${idx + 1}`
                              : isVideoMediaUrl(item.url)
                                ? `Video demo bài viết #${idx + 1}`
                                : "Ảnh / Video bài viết"),
                          url: item.url,
                        })),
                      },
                      `Đã lưu & đồng bộ ${cleaned.length} ảnh/video đúng thứ tự vào bài viết.`
                    );
                  }}
                  onReorderSavedAssets={async (orderedAssetIds) => {
                    if (orderedAssetIds.length < 2) return;
                    await onRunPatch(
                      { reorderAssetIds: orderedAssetIds },
                      "Đã đồng bộ thứ tự ảnh mới."
                    );
                  }}
                  onRemoveSavedAsset={async (assetId) => {
                    await onRunPatch(
                      { deleteAssetId: assetId },
                      "Đã gỡ ảnh đính kèm."
                    );
                  }}
                  mediaUrl={drawerPreviewMediaUrls[0] || null}
                  mediaUrls={drawerPreviewMediaUrls}
                  title={task.title}
                />
              );
            })()}
          </div>
        )}
          </div>
        </>
      )}

      {/* Link Google Drive / Canva / Ảnh Demo */}
      <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {linkOnlyOutput
                ? "Ảnh Demo & Link Output (Google Drive / Canva / Video...)"
                : "Ảnh Demo & Link File (Google Drive / Canva / Bài đăng)"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              data-testid="qc-upload-demo-img-label"
              className={`rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                saving || uploadingDemoImg || uploadingDemoVid
                  ? "opacity-60 pointer-events-none"
                  : ""
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              {uploadingDemoImg ? "Đang tải ảnh..." : "Tải ảnh Demo lên"}
              <input
                type="file"
                accept="image/*"
                multiple
                data-testid="qc-upload-demo-img-input"
                className="hidden"
                disabled={saving || uploadingDemoImg || uploadingDemoVid}
                onChange={(e) => {
                  void handleUploadDemoImages(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            <label
              data-testid="qc-upload-demo-video-label"
              title="Tải video demo trực tiếp (MP4, WebM, MOV • tối đa 2GB qua Vercel Blob)"
              className={`rounded-xl border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-900 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                saving || uploadingDemoImg || uploadingDemoVid
                  ? "opacity-60 pointer-events-none"
                  : ""
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              {uploadingDemoVid
                ? `Đang tải video (${demoVidProgress ?? 0}%)...`
                : "Tải Video Demo"}
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg,.mp4,.webm,.mov,.m4v,.ogv"
                multiple
                data-testid="qc-upload-demo-video-input"
                className="hidden"
                disabled={saving || uploadingDemoImg || uploadingDemoVid}
                onChange={(e) => {
                  void handleUploadDemoVideos(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>

        {task.isOutsideDepartment && (
          <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-2 text-[11px] font-semibold text-orange-900">
            💡 Ảnh Demo, Link Demo &amp; Final gắn ở đây sẽ hiển thị trực tiếp cho phòng ban ngoài xem trên link tra cứu <code>/order-ngoai</code>.
          </div>
        )}

        {(() => {
          const isMediaOrderTask =
            task.isMediaOrder ||
            task.taskType === "MEDIA_IMAGE" ||
            task.taskType === "MEDIA_VIDEO";

          if (isMediaOrderTask) {
            const split = splitMediaOrderAssets(task);
            const deliverableGallery: GalleryAssetItem[] =
              split.mediaDeliverableAssets.map((a) => ({
                id: a.id,
                kind: a.kind,
                label: a.label,
                url: a.url,
                uploaderName: a.createdBy?.name,
                removable: true,
              }));
            const orderRefGallery: GalleryAssetItem[] = [
              ...split.orderReferenceAssets.map((a) => ({
                id: a.id,
                kind: a.kind,
                label: a.label,
                url: a.url,
                sourceTag:
                  a.kind === "DEMO" ? "Demo người order" : "Người order gửi",
                uploaderName: a.createdBy?.name,
                removable: true,
              })),
              ...split.parentReferenceAssets.map((a) => ({
                id: `parent-${a.id}`,
                kind: a.kind,
                label: a.label,
                url: a.url,
                sourceTag: task.parentTask
                  ? `Bài gốc [${task.parentTask.code}]`
                  : "Từ bài gốc",
                uploaderName: a.createdBy?.name,
                removable: false,
              })),
            ];

            return (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Thành phẩm Media đã nộp ({deliverableGallery.length})
                  </div>
                  <AssetPreviewGallery
                    items={deliverableGallery}
                    emptyText="Chưa có thành phẩm (Ảnh Demo / Link Final) nào được Media nộp lên."
                    removing={saving}
                    onRemove={(assetId) =>
                      void onRunPatch(
                        { deleteAssetId: assetId },
                        "Đã gỡ tệp đính kèm."
                      )
                    }
                    testIdPrefix="qc-media-deliverables"
                  />
                </div>

                {orderRefGallery.length > 0 && (
                  <div className="rounded-xl border border-amber-200/90 bg-amber-50/45 p-3 space-y-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                      Bản Demo &amp; Tư liệu từ người Order ({orderRefGallery.length})
                    </div>
                    <AssetPreviewGallery
                      items={orderRefGallery}
                      compact
                      removing={saving}
                      onRemove={(assetId) =>
                        void onRunPatch(
                          { deleteAssetId: assetId },
                          "Đã gỡ tệp tư liệu."
                        )
                      }
                      testIdPrefix="qc-order-ref-gallery"
                    />
                  </div>
                )}
              </div>
            );
          }

          const allGallery: GalleryAssetItem[] = task.assets.map((a) => ({
            id: a.id,
            kind: a.kind,
            label: a.label,
            url: a.url,
            uploaderName: a.createdBy?.name,
            removable: true,
          }));

          return (
            <AssetPreviewGallery
              items={allGallery}
              emptyText="Chưa có ảnh demo hoặc link file nào được gắn vào thẻ này."
              removing={saving}
              onRemove={(assetId) =>
                void onRunPatch(
                  { deleteAssetId: assetId },
                  "Đã gỡ tệp đính kèm."
                )
              }
              testIdPrefix="qc-all-assets"
            />
          );
        })()}

        <form
          onSubmit={handleAddAsset}
          className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2"
        >
          <select
            value={assetKind}
            onChange={(e) => setAssetKind(e.target.value as AssetKind)}
            className="sm:col-span-3 rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white"
          >
            <option value="DEMO">Link Demo</option>
            <option value="FINAL">Link Final</option>
            <option value="BRIEF_REF">Brief / Tư liệu</option>
            <option value="PUBLISHED_LINK">Link bài đã đăng</option>
          </select>
          <input
            type="text"
            value={assetLabel}
            onChange={(e) => setAssetLabel(e.target.value)}
            placeholder="Ghi chú (vd: Demo v2)"
            className="sm:col-span-3 rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
          />
          <input
            type="url"
            required
            value={assetUrl}
            onChange={(e) => setAssetUrl(e.target.value)}
            placeholder="Dán link Drive / Canva..."
            className="sm:col-span-4 rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            Gắn link
          </button>
          {Boolean(extractGoogleDriveFileId(assetUrl)) && (
            <label className="sm:col-span-12 inline-flex items-center gap-1.5 text-[11px] font-semibold text-violet-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={markDriveAsVideo}
                onChange={(e) => setMarkDriveAsVideo(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-violet-300 text-violet-600 focus:ring-violet-500"
              />
              🎬 Phát trực tiếp dạng Video Google Drive (nhúng player xem không giới hạn dung lượng)
            </label>
          )}
        </form>
      </div>
    </div>
  );
}
