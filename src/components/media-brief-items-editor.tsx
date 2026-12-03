"use client";

import { useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Plus,
  Ruler,
  Trash2,
} from "lucide-react";
import {
  CUSTOM_DIMENSION_PRESETS,
  FB_POST_LAYOUTS,
  FB_POST_LAYOUT_GROUPS,
  computeAspectRatioText,
  formatCustomRatioText,
  parseCustomRatioText,
  type CustomDimensionUnit,
} from "@/lib/constants";
import {
  CUSTOM_IMAGE_RATIO_OPTION,
  IMAGE_RATIO_OPTIONS,
  VIDEO_ORDER_KIND_META,
  VIDEO_RATIO_OPTIONS,
  createDefaultEditScript,
  createDefaultShootScript,
  createEmptyMediaBriefItem,
  getItemVideoOrderKind,
  type MediaBriefItem,
  type VideoOrderKind,
} from "@/lib/media-brief";
import { VideoScriptBriefEditor } from "@/components/video-script-brief-editor";

function CustomImageRatioFields({
  itemId,
  value,
  onChange,
}: {
  itemId: string;
  value: string;
  onChange: (nextRatio: string) => void;
}) {
  const initialParsed = parseCustomRatioText(value);
  const [prevValue, setPrevValue] = useState(value);
  const [widthDraft, setWidthDraft] = useState(initialParsed.width || "1080");
  const [heightDraft, setHeightDraft] = useState(initialParsed.height || "1350");
  const [unitDraft, setUnitDraft] = useState<CustomDimensionUnit>(
    initialParsed.unit
  );
  const [noteDraft, setNoteDraft] = useState(initialParsed.note);

  if (prevValue !== value) {
    setPrevValue(value);
    const nextParsed = parseCustomRatioText(value);
    if (nextParsed.width && nextParsed.height) {
      setWidthDraft(nextParsed.width);
      setHeightDraft(nextParsed.height);
      setUnitDraft(nextParsed.unit);
      setNoteDraft(nextParsed.note);
    }
  }

  const numW = Number(widthDraft);
  const numH = Number(heightDraft);
  const validDims =
    Number.isFinite(numW) && Number.isFinite(numH) && numW > 0 && numH > 0;
  const ratioText = validDims ? computeAspectRatioText(numW, numH) : "";

  function emitChange(
    wStr: string,
    hStr: string,
    u: CustomDimensionUnit,
    n: string
  ) {
    const w = Number(wStr);
    const h = Number(hStr);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      const formatted = formatCustomRatioText(w, h, u, n);
      setPrevValue(formatted);
      onChange(formatted);
    } else if (n.trim()) {
      setPrevValue(n.trim());
      onChange(n.trim());
    }
  }

  return (
    <div
      data-testid={`custom-item-ratio-${itemId}`}
      className="mt-1.5 rounded-xl border border-amber-200 bg-amber-50/75 p-2 space-y-1.5"
    >
      <div className="flex flex-wrap items-center gap-1">
        <input
          type="number"
          min={1}
          max={50000}
          step="any"
          aria-label="Rộng tùy chỉnh"
          data-testid="brief-custom-width"
          value={widthDraft}
          onChange={(e) => {
            const v = e.target.value;
            setWidthDraft(v);
            emitChange(v, heightDraft, unitDraft, noteDraft);
          }}
          placeholder="Rộng"
          className="w-[66px] rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
        />
        <span className="font-black text-amber-700">×</span>
        <input
          type="number"
          min={1}
          max={50000}
          step="any"
          aria-label="Cao tùy chỉnh"
          data-testid="brief-custom-height"
          value={heightDraft}
          onChange={(e) => {
            const v = e.target.value;
            setHeightDraft(v);
            emitChange(widthDraft, v, unitDraft, noteDraft);
          }}
          placeholder="Cao"
          className="w-[66px] rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
        />
        <select
          aria-label="Đơn vị kích thước"
          data-testid="brief-custom-unit"
          value={unitDraft}
          onChange={(e) => {
            const nextUnit = e.target.value as CustomDimensionUnit;
            setUnitDraft(nextUnit);
            emitChange(widthDraft, heightDraft, nextUnit, noteDraft);
          }}
          className="rounded-lg border border-amber-300 bg-white px-1.5 py-1 text-xs font-bold text-slate-800 cursor-pointer"
        >
          <option value="px">px</option>
          <option value="cm">cm</option>
          <option value="mm">mm</option>
        </select>
        <button
          type="button"
          onClick={() => {
            const nextW = heightDraft;
            const nextH = widthDraft;
            setWidthDraft(nextW);
            setHeightDraft(nextH);
            emitChange(nextW, nextH, unitDraft, noteDraft);
          }}
          title="Đảo chiều Rộng ⇄ Cao"
          className="rounded-lg border border-amber-200 bg-white hover:bg-amber-100 p-1 text-amber-800 cursor-pointer"
        >
          <ArrowLeftRight className="w-3 h-3" />
        </button>
        {ratioText && (
          <span className="rounded-md bg-white border border-amber-200 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
            {ratioText}
          </span>
        )}
      </div>

      <input
        type="text"
        value={noteDraft}
        onChange={(e) => {
          const v = e.target.value;
          setNoteDraft(v);
          emitChange(widthDraft, heightDraft, unitDraft, v);
        }}
        placeholder="Loại ấn phẩm (tùy chọn: Standee, Banner Web, A3...)"
        className="w-full rounded-lg border border-amber-200/90 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-amber-500 focus:outline-none"
      />

      <div className="flex flex-wrap gap-1">
        {CUSTOM_DIMENSION_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              const w = String(preset.width);
              const h = String(preset.height);
              const n = preset.note || "";
              setWidthDraft(w);
              setHeightDraft(h);
              setUnitDraft(preset.unit);
              setNoteDraft(n);
              emitChange(w, h, preset.unit, n);
            }}
            className="rounded-md border border-amber-200 bg-white hover:bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 cursor-pointer"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface MediaBriefItemsEditorProps {
  items: MediaBriefItem[];
  onChange: (next: MediaBriefItem[]) => void;
  isVideo: boolean;
  /** Kích thước mặc định khi bấm + Thêm ảnh/video mới */
  defaultItemRatio?: string;
  defaultVideoKind?: VideoOrderKind;
  showItemVideoKindSwitcher?: boolean;
  compact?: boolean;
}

export function MediaBriefItemsEditor({
  items,
  onChange,
  isVideo,
  defaultItemRatio,
  defaultVideoKind = "SHOOT_AND_EDIT",
  showItemVideoKindSwitcher = true,
  compact = false,
}: MediaBriefItemsEditorProps) {
  const ratioPresets = isVideo ? VIDEO_RATIO_OPTIONS : IMAGE_RATIO_OPTIONS;
  const itemLabel = isVideo ? "Video" : "Ảnh";
  const unitLabel = isVideo ? "video" : "ảnh";
  const useStructuredVideoScript = isVideo;

  // Bảng tạo nhanh kích thước tùy chỉnh hàng loạt cho Order hình ảnh
  const [batchCustomOpen, setBatchCustomOpen] = useState(false);
  const [batchCount, setBatchCount] = useState<number>(Math.max(1, items.length));
  const [batchWidth, setBatchWidth] = useState("1080");
  const [batchHeight, setBatchHeight] = useState("1350");
  const [batchUnit, setBatchUnit] = useState<CustomDimensionUnit>("px");
  const [batchNote, setBatchNote] = useState("");

  function updateItem(id: string, patch: Partial<MediaBriefItem>) {
    onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function addItem() {
    onChange([
      ...items,
      createEmptyMediaBriefItem(
        isVideo,
        defaultItemRatio || undefined,
        undefined,
        isVideo ? defaultVideoKind : undefined
      ),
    ]);
  }

  function removeItem(id: string) {
    if (items.length <= 1) return;
    onChange(items.filter((it) => it.id !== id));
  }

  function applyFacebookLayoutTemplate(layoutKey: string) {
    const spec = FB_POST_LAYOUTS[layoutKey];
    if (!spec) return;
    const generated: MediaBriefItem[] = spec.slotSpecs.map((slot, idx) => {
      const existing = items[idx];
      return {
        id: existing?.id || createEmptyMediaBriefItem(false).id,
        ratio: `${slot.size} (${slot.label})`,
        content: existing?.content || "",
        mainText: existing?.mainText || "",
        subText: existing?.subText || "",
        illustration: existing?.illustration || "",
        sampleUrl: existing?.sampleUrl || "",
        note: existing?.note || `${spec.label} — ${slot.label}`,
      };
    });
    onChange(generated);
  }

  function applyBatchCustomDimensions() {
    const w = Number(batchWidth);
    const h = Number(batchHeight);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
    const count = Math.max(1, Math.min(30, Math.round(batchCount || 1)));
    const ratioStr = formatCustomRatioText(w, h, batchUnit, batchNote);
    const generated: MediaBriefItem[] = Array.from({ length: count }, (_, idx) => {
      const existing = items[idx];
      return {
        id: existing?.id || createEmptyMediaBriefItem(false).id,
        ratio: ratioStr,
        content: existing?.content || "",
        mainText: existing?.mainText || "",
        subText: existing?.subText || "",
        illustration: existing?.illustration || "",
        sampleUrl: existing?.sampleUrl || "",
        note: existing?.note || (batchNote.trim() ? `${batchNote.trim()} #${idx + 1}` : ""),
      };
    });
    onChange(generated);
    setBatchCustomOpen(false);
  }

  function handleChangeItemVideoKind(item: MediaBriefItem, nextKind: VideoOrderKind) {
    updateItem(item.id, {
      videoKind: nextKind,
      shootScript:
        nextKind === "SHOOT_AND_EDIT"
          ? item.shootScript ?? createDefaultShootScript()
          : item.shootScript,
      editScript:
        nextKind === "EDIT_ONLY"
          ? item.editScript ?? createDefaultEditScript()
          : item.editScript,
    });
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold text-slate-800">
            {isVideo
              ? "Kịch bản & Thông tin brief chi tiết cho từng video"
              : "Thông tin brief chi tiết cho từng ảnh"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              isVideo
                ? "bg-violet-50 text-violet-700 border border-violet-200"
                : "bg-blue-50 text-blue-700 border border-blue-200"
            }`}
          >
            Tổng: {items.length} {unitLabel}
          </span>
        </div>
        <button
          type="button"
          data-testid="media-brief-add-item-btn"
          onClick={addItem}
          className={`rounded-lg px-2.5 py-1 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer ${
            isVideo
              ? "bg-violet-600 hover:bg-violet-700"
              : "bg-blue-600 hover:bg-blue-700"
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          Thêm {unitLabel}
        </button>
      </div>

      {!isVideo && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-sky-900">
              <LayoutGrid className="w-3.5 h-3.5 text-sky-600" />
              Tạo nhanh đủ slot &amp; kích thước ảnh:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    applyFacebookLayoutTemplate(e.target.value);
                    e.target.value = "";
                  }
                }}
                className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 cursor-pointer max-w-full"
              >
                <option value="">
                  -- Chọn bố cục Facebook (tự điền px) --
                </option>
                {FB_POST_LAYOUT_GROUPS.map((grp) => (
                  <optgroup key={grp} label={grp}>
                    {Object.entries(FB_POST_LAYOUTS)
                      .filter(([, meta]) => meta.group === grp)
                      .map(([key, meta]) => (
                        <option key={key} value={key}>
                          {meta.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>

              <button
                type="button"
                data-testid="toggle-batch-custom-size-btn"
                onClick={() => {
                  setBatchCount(Math.max(1, items.length));
                  setBatchCustomOpen((v) => !v);
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                  batchCustomOpen
                    ? "border-amber-500 bg-amber-500 text-white"
                    : "border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                Kích thước tùy chỉnh
              </button>
            </div>
          </div>

          {batchCustomOpen && (
            <div
              data-testid="batch-custom-size-panel"
              className="rounded-2xl border border-blue-100/90 bg-white shadow-sm p-2.5 space-y-2"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                  Số ảnh:
                  <input
                    type="number"
                    min={1}
                    max={30}
                    data-testid="batch-custom-count"
                    value={batchCount}
                    onChange={(e) =>
                      setBatchCount(Math.max(1, Math.min(30, Number(e.target.value || 1))))
                    }
                    className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-center"
                  />
                </label>

                <span className="text-slate-300">|</span>

                <input
                  type="number"
                  min={1}
                  max={50000}
                  step="any"
                  aria-label="Chiều rộng hàng loạt"
                  data-testid="batch-custom-width"
                  value={batchWidth}
                  onChange={(e) => setBatchWidth(e.target.value)}
                  placeholder="Rộng"
                  className="w-[70px] rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold"
                />
                <span className="font-black text-amber-700">×</span>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  step="any"
                  aria-label="Chiều cao hàng loạt"
                  data-testid="batch-custom-height"
                  value={batchHeight}
                  onChange={(e) => setBatchHeight(e.target.value)}
                  placeholder="Cao"
                  className="w-[70px] rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold"
                />
                <select
                  aria-label="Đơn vị hàng loạt"
                  data-testid="batch-custom-unit"
                  value={batchUnit}
                  onChange={(e) =>
                    setBatchUnit(e.target.value as CustomDimensionUnit)
                  }
                  className="rounded-lg border border-amber-300 bg-white px-1.5 py-1 text-xs font-bold cursor-pointer"
                >
                  <option value="px">px</option>
                  <option value="cm">cm</option>
                  <option value="mm">mm</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const nextW = batchHeight;
                    const nextH = batchWidth;
                    setBatchWidth(nextW);
                    setBatchHeight(nextH);
                  }}
                  title="Đảo chiều Rộng ⇄ Cao"
                  className="rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 p-1 text-amber-800 cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
                <input
                  type="text"
                  value={batchNote}
                  onChange={(e) => setBatchNote(e.target.value)}
                  placeholder="Tên loại ấn phẩm (vd: Standee, Banner...)"
                  className="flex-1 min-w-[140px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  data-testid="apply-batch-custom-size-btn"
                  onClick={applyBatchCustomDimensions}
                  className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Áp dụng
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                <span className="text-slate-500 font-semibold">Mẫu nhanh:</span>
                {CUSTOM_DIMENSION_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBatchWidth(String(preset.width));
                      setBatchHeight(String(preset.height));
                      setBatchUnit(preset.unit);
                      setBatchNote(preset.note || "");
                    }}
                    className="rounded-md border border-amber-200 bg-amber-50/70 hover:bg-amber-100 px-2 py-0.5 font-bold text-amber-900 cursor-pointer"
                  >
                    {preset.label}
                    {preset.note ? ` · ${preset.note}` : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="space-y-3">
        {items.map((item, idx) => {
          const customOptionKey = isVideo ? "Khác" : CUSTOM_IMAGE_RATIO_OPTION;
          const isStandardPreset =
            item.ratio !== customOptionKey &&
            item.ratio !== "Khác" &&
            (ratioPresets as readonly string[]).includes(item.ratio);
          const selectVal = isStandardPreset ? item.ratio : customOptionKey;
          const itemVideoKind: VideoOrderKind =
            getItemVideoOrderKind(item) || defaultVideoKind;

          return (
            <div
              key={item.id}
              className={`rounded-xl border p-3 space-y-2.5 ${
                isVideo
                  ? itemVideoKind === "SHOOT_AND_EDIT"
                    ? "border-emerald-200/90 bg-emerald-50/25"
                    : "border-violet-200/90 bg-violet-50/25"
                  : "border-blue-200/80 bg-blue-50/25"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                      isVideo ? "text-slate-900" : "text-blue-900"
                    }`}
                  >
                    {isVideo ? (
                      <Film className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                    )}
                    {itemLabel} {idx + 1}
                  </span>
                  {isVideo &&
                    (showItemVideoKindSwitcher ? (
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                        {(["SHOOT_AND_EDIT", "EDIT_ONLY"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => handleChangeItemVideoKind(item, k)}
                            className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                              itemVideoKind === k
                                ? k === "SHOOT_AND_EDIT"
                                  ? "bg-emerald-600 text-white"
                                  : "bg-violet-600 text-white"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {VIDEO_ORDER_KIND_META[k].label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${VIDEO_ORDER_KIND_META[itemVideoKind].badgeClass}`}
                      >
                        {VIDEO_ORDER_KIND_META[itemVideoKind].label}
                      </span>
                    ))}
                </div>

                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    title={`Xóa ${itemLabel} ${idx + 1}`}
                    className="rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                className={`grid grid-cols-1 gap-2.5 text-xs ${
                  compact ? "sm:grid-cols-2" : "md:grid-cols-3"
                }`}
              >
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {isVideo ? "Tỷ lệ / Định dạng video" : "Kích thước / Tỷ lệ ảnh"}
                  </label>
                  <select
                    data-testid={`media-item-ratio-select-${idx + 1}`}
                    value={selectVal}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === customOptionKey || v === "Khác") {
                        updateItem(item.id, {
                          ratio: isVideo
                            ? ""
                            : formatCustomRatioText(1080, 1350, "px"),
                        });
                      } else {
                        updateItem(item.id, { ratio: v });
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    {ratioPresets.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === CUSTOM_IMAGE_RATIO_OPTION
                          ? "✏️ Kích thước tùy chỉnh (Rộng × Cao)..."
                          : opt}
                      </option>
                    ))}
                  </select>
                  {!isStandardPreset &&
                    (isVideo ? (
                      <input
                        type="text"
                        value={item.ratio}
                        onChange={(e) =>
                          updateItem(item.id, { ratio: e.target.value })
                        }
                        placeholder="VD: 9:16 • 30s, hoặc 16:9 • 2p..."
                        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    ) : (
                      <CustomImageRatioFields
                        itemId={item.id}
                        value={item.ratio}
                        onChange={(nextRatio) =>
                          updateItem(item.id, { ratio: nextRatio })
                        }
                      />
                    ))}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ref (Mẫu tham khảo)
                  </label>
                  <input
                    type="text"
                    data-testid={`media-item-ref-${idx + 1}`}
                    value={item.sampleUrl}
                    onChange={(e) =>
                      updateItem(item.id, { sampleUrl: e.target.value })
                    }
                    placeholder="Link Drive/Canva/Pinterest hoặc mô tả ref..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>

                {!compact && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Note (Ghi chú)
                    </label>
                    <input
                      type="text"
                      data-testid={`media-item-note-${idx + 1}`}
                      value={item.note}
                      onChange={(e) =>
                        updateItem(item.id, { note: e.target.value })
                      }
                      placeholder="Lưu ý riêng, định dạng xuất..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {useStructuredVideoScript ? (
                <div className="space-y-2">
                  <VideoScriptBriefEditor
                    videoIndex={idx}
                    videoKind={itemVideoKind}
                    shootScript={item.shootScript}
                    editScript={item.editScript}
                    onChangeVideoKind={(nextKind) =>
                      handleChangeItemVideoKind(item, nextKind)
                    }
                    onChangeShootScript={(nextShoot) =>
                      updateItem(item.id, {
                        videoKind: "SHOOT_AND_EDIT",
                        shootScript: nextShoot,
                      })
                    }
                    onChangeEditScript={(nextEdit) =>
                      updateItem(item.id, {
                        videoKind: "EDIT_ONLY",
                        editScript: nextEdit,
                      })
                    }
                    showKindSwitcher={false}
                    compact={compact}
                  />

                  {item.content.trim() && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-900">
                          📝 Ghi chú nội dung cũ / tóm tắt nhanh:
                        </span>
                        <button
                          type="button"
                          onClick={() => updateItem(item.id, { content: "" })}
                          className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          Xóa tóm tắt này
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={item.content}
                        onChange={(e) =>
                          updateItem(item.id, { content: e.target.value })
                        }
                        className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {/* Text chính + Text phụ cạnh nhau */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Text chính
                      </label>
                      <textarea
                        rows={2}
                        data-testid={`media-item-main-text-${idx + 1}`}
                        value={item.mainText ?? ""}
                        onChange={(e) =>
                          updateItem(item.id, { mainText: e.target.value })
                        }
                        placeholder="Tiêu đề / chữ nổi bật nhất trên ấn phẩm..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Text phụ
                      </label>
                      <textarea
                        rows={2}
                        data-testid={`media-item-sub-text-${idx + 1}`}
                        value={item.subText ?? ""}
                        onChange={(e) =>
                          updateItem(item.id, { subText: e.target.value })
                        }
                        placeholder="Mô tả phụ, thời gian, ưu đãi, CTA..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Hình ảnh minh họa */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {isVideo
                        ? "Hình ảnh minh họa / Bối cảnh video"
                        : "Hình ảnh minh họa"}
                    </label>
                    <textarea
                      rows={2}
                      data-testid={`media-item-illustration-${idx + 1}`}
                      value={item.illustration ?? ""}
                      onChange={(e) =>
                        updateItem(item.id, { illustration: e.target.value })
                      }
                      placeholder={
                        isVideo
                          ? "Bối cảnh quay, hình ảnh minh họa, nhân vật, phong cách..."
                          : "Hình sản phẩm, người mẫu, bối cảnh, bố cục mong muốn..."
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {/* Giữ tương thích ngược cho các đơn cũ chỉ lưu ô Nội dung chi tiết */}
                  {item.content.trim() && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-900">
                          Nội dung chi tiết (dữ liệu cũ)
                        </span>
                        <button
                          type="button"
                          onClick={() => updateItem(item.id, { content: "" })}
                          className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          Xóa phần cũ
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={item.content}
                        onChange={(e) =>
                          updateItem(item.id, { content: e.target.value })
                        }
                        className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {compact && (
                <div className="text-xs">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Note (Ghi chú)
                  </label>
                  <input
                    type="text"
                    data-testid={`media-item-note-${idx + 1}`}
                    value={item.note}
                    onChange={(e) =>
                      updateItem(item.id, { note: e.target.value })
                    }
                    placeholder="Lưu ý riêng, định dạng xuất..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
