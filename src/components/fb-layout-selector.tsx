"use client";

import { useState } from "react";
import { ArrowLeftRight, Check, Ruler } from "lucide-react";
import {
  CUSTOM_DIMENSION_PRESETS,
  FB_POST_LAYOUTS,
  FB_POST_LAYOUT_GROUPS,
  computeAspectRatioText,
  formatCustomLayoutValue,
  parseCustomLayoutValue,
  type CustomDimensionUnit,
} from "@/lib/constants";

interface FbLayoutSelectorProps {
  value: string;
  onChange: (nextLayout: string) => void;
  /** Khi bật true (Output Check / Task Drawer), chỉ gọi onChange khi bấm Áp dụng / Enter / Blur để tránh bắn PATCH mỗi phím */
  commitOnApply?: boolean;
  selectClassName?: string;
  compact?: boolean;
}

export function FbLayoutSelector({
  value,
  onChange,
  commitOnApply = false,
  selectClassName = "rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs",
  compact = false,
}: FbLayoutSelectorProps) {
  const parsed = parseCustomLayoutValue(value);
  const isCustom = Boolean(parsed);

  const [prevValue, setPrevValue] = useState(value);
  const [widthDraft, setWidthDraft] = useState(
    parsed ? String(parsed.width) : "1080"
  );
  const [heightDraft, setHeightDraft] = useState(
    parsed ? String(parsed.height) : "1350"
  );
  const [unitDraft, setUnitDraft] = useState<CustomDimensionUnit>(
    parsed?.unit ?? "px"
  );

  if (prevValue !== value) {
    setPrevValue(value);
    const nextParsed = parseCustomLayoutValue(value);
    if (nextParsed) {
      setWidthDraft(String(nextParsed.width));
      setHeightDraft(String(nextParsed.height));
      setUnitDraft(nextParsed.unit);
    }
  }

  const numW = Number(widthDraft);
  const numH = Number(heightDraft);
  const isValidDims =
    Number.isFinite(numW) && Number.isFinite(numH) && numW > 0 && numH > 0;
  const liveRatioText = isValidDims ? computeAspectRatioText(numW, numH) : "";
  const formattedDraft = isValidDims
    ? formatCustomLayoutValue(numW, numH, unitDraft)
    : value;
  const isDirty = isCustom && isValidDims && formattedDraft !== value;

  function commitCustom(
    w: number,
    h: number,
    u: CustomDimensionUnit,
    force = false
  ) {
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
    const nextVal = formatCustomLayoutValue(w, h, u);
    if (force || !commitOnApply) {
      if (nextVal !== value) {
        onChange(nextVal);
      }
    }
  }

  function handleSelectChange(nextKey: string) {
    if (nextKey === "CUSTOM") {
      const w = Number(widthDraft) > 0 ? Number(widthDraft) : 1080;
      const h = Number(heightDraft) > 0 ? Number(heightDraft) : 1350;
      setWidthDraft(String(w));
      setHeightDraft(String(h));
      onChange(formatCustomLayoutValue(w, h, unitDraft));
      return;
    }
    onChange(nextKey);
  }

  function handleSwap() {
    const nextW = heightDraft;
    const nextH = widthDraft;
    setWidthDraft(nextW);
    setHeightDraft(nextH);
    const w = Number(nextW);
    const h = Number(nextH);
    commitCustom(w, h, unitDraft, true);
  }

  function handleApplyPreset(
    w: number,
    h: number,
    u: CustomDimensionUnit
  ) {
    setWidthDraft(String(w));
    setHeightDraft(String(h));
    setUnitDraft(u);
    commitCustom(w, h, u, true);
  }

  const selectValue = isCustom
    ? "CUSTOM"
    : FB_POST_LAYOUTS[value]
      ? value
      : "SINGLE_SQUARE";

  return (
    <div className="space-y-1.5 w-full">
      <select
        data-testid="fb-layout-select"
        value={selectValue}
        onChange={(e) => handleSelectChange(e.target.value)}
        title="Chọn bố cục chuẩn Facebook hoặc nhập kích thước tùy chỉnh"
        className={selectClassName}
      >
        {FB_POST_LAYOUT_GROUPS.map((grp) => (
          <optgroup key={grp} label={grp}>
            {Object.entries(FB_POST_LAYOUTS)
              .filter(([, meta]) => meta.group === grp)
              .map(([k, meta]) => (
                <option key={k} value={k}>
                  {meta.label}
                </option>
              ))}
          </optgroup>
        ))}
        <optgroup label="Tùy chỉnh">
          <option value="CUSTOM">
            {isCustom && parsed
              ? `✏️ Kích thước tùy chỉnh (${parsed.label})`
              : "✏️ Kích thước tùy chỉnh (Rộng × Cao)..."}
          </option>
        </optgroup>
      </select>

      {isCustom && (
        <div
          data-testid="custom-layout-size-bar"
          className={`rounded-xl border border-amber-200 bg-amber-50/75 px-2.5 py-2 space-y-1.5 text-[11px] ${
            compact ? "" : ""
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-amber-900 shrink-0">
              <Ruler className="w-3 h-3 text-amber-700" />
              Kích thước:
            </span>
            <input
              type="number"
              min={1}
              max={50000}
              step="any"
              aria-label="Chiều rộng tùy chỉnh"
              data-testid="custom-layout-width"
              value={widthDraft}
              onChange={(e) => {
                const v = e.target.value;
                setWidthDraft(v);
                commitCustom(Number(v), Number(heightDraft), unitDraft, false);
              }}
              onBlur={() => {
                if (commitOnApply && isValidDims) {
                  commitCustom(numW, numH, unitDraft, true);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isValidDims) {
                  e.preventDefault();
                  commitCustom(numW, numH, unitDraft, true);
                }
              }}
              placeholder="Rộng"
              className="w-[70px] rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
            />
            <span className="font-black text-amber-700">×</span>
            <input
              type="number"
              min={1}
              max={50000}
              step="any"
              aria-label="Chiều cao tùy chỉnh"
              data-testid="custom-layout-height"
              value={heightDraft}
              onChange={(e) => {
                const v = e.target.value;
                setHeightDraft(v);
                commitCustom(Number(widthDraft), Number(v), unitDraft, false);
              }}
              onBlur={() => {
                if (commitOnApply && isValidDims) {
                  commitCustom(numW, numH, unitDraft, true);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isValidDims) {
                  e.preventDefault();
                  commitCustom(numW, numH, unitDraft, true);
                }
              }}
              placeholder="Cao"
              className="w-[70px] rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
            />
            <select
              aria-label="Đơn vị kích thước tùy chỉnh"
              data-testid="custom-layout-unit"
              value={unitDraft}
              onChange={(e) => {
                const nextUnit = e.target.value as CustomDimensionUnit;
                setUnitDraft(nextUnit);
                commitCustom(numW, numH, nextUnit, true);
              }}
              className="rounded-lg border border-amber-300 bg-white px-1.5 py-1 text-xs font-bold text-slate-800 cursor-pointer"
            >
              <option value="px">px</option>
              <option value="cm">cm</option>
              <option value="mm">mm</option>
            </select>
            <button
              type="button"
              onClick={handleSwap}
              title="Đảo chiều Rộng ⇄ Cao"
              className="rounded-lg border border-amber-200 bg-white hover:bg-amber-100 p-1 text-amber-800 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
            {liveRatioText && (
              <span className="rounded-md bg-white border border-amber-200 px-1.5 py-0.5 text-[10.5px] font-extrabold text-amber-900">
                Tỷ lệ {liveRatioText}
              </span>
            )}
            {commitOnApply && isDirty && (
              <button
                type="button"
                data-testid="custom-layout-apply-btn"
                onClick={() => commitCustom(numW, numH, unitDraft, true)}
                className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2 py-1 text-[10.5px] font-extrabold inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                Áp dụng
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-semibold text-amber-800/80 mr-0.5">
              Mẫu nhanh:
            </span>
            {CUSTOM_DIMENSION_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  handleApplyPreset(preset.width, preset.height, preset.unit)
                }
                className="rounded-md border border-amber-200/90 bg-white hover:bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 cursor-pointer transition"
              >
                {preset.label}
                {preset.note ? ` · ${preset.note}` : ""}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
