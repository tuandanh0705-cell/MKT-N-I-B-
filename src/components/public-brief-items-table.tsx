"use client";

import { ArrowLeftRight, Layers, Plus, Trash2 } from "lucide-react";
import {
  computeAspectRatioText,
  formatCustomRatioText,
  type CustomDimensionUnit,
} from "@/lib/constants";
import {
  CUSTOM_IMAGE_RATIO_OPTION,
  IMAGE_RATIO_OPTIONS,
  VIDEO_RATIO_OPTIONS,
} from "@/lib/media-brief";

export interface PublicBriefRowDraft {
  id: string;
  overrideSize: boolean;
  sizeSelect: string;
  customWidth: string;
  customHeight: string;
  customUnit: CustomDimensionUnit;
  mainText: string;
  subText: string;
  illustration: string;
  ref: string;
  note: string;
}

export function createEmptyPublicBriefRow(
  index: number,
  isVideo: boolean,
  stableId?: string
): PublicBriefRowDraft {
  return {
    id:
      stableId ||
      `pub-row-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    overrideSize: false,
    sizeSelect: isVideo ? VIDEO_RATIO_OPTIONS[0] : IMAGE_RATIO_OPTIONS[0],
    customWidth: "1080",
    customHeight: "1350",
    customUnit: "px",
    mainText: "",
    subText: "",
    illustration: "",
    ref: "",
    note: "",
  };
}

export function resolvePublicRowRatio(
  row: PublicBriefRowDraft,
  defaultSizeSpec: string,
  isVideo: boolean
): string {
  if (!row.overrideSize) return defaultSizeSpec;
  if (!isVideo && row.sizeSelect === CUSTOM_IMAGE_RATIO_OPTION) {
    const w = Number(row.customWidth);
    const h = Number(row.customHeight);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return formatCustomRatioText(w, h, row.customUnit);
    }
    return defaultSizeSpec;
  }
  return row.sizeSelect || defaultSizeSpec;
}

interface PublicBriefItemsTableProps {
  rows: PublicBriefRowDraft[];
  isVideo: boolean;
  defaultSizeSpec: string;
  onUpdateRow: (id: string, patch: Partial<PublicBriefRowDraft>) => void;
  onAddRow: () => void;
  onRemoveRow: (id: string) => void;
}

export function PublicBriefItemsTable({
  rows,
  isVideo,
  defaultSizeSpec,
  onUpdateRow,
  onAddRow,
  onRemoveRow,
}: PublicBriefItemsTableProps) {
  const unitName = isVideo ? "video" : "ảnh";
  const filledCount = rows.filter(
    (r) =>
      r.mainText.trim() ||
      r.subText.trim() ||
      r.illustration.trim() ||
      r.ref.trim() ||
      r.note.trim()
  ).length;
  const ratioOptions = isVideo ? VIDEO_RATIO_OPTIONS : IMAGE_RATIO_OPTIONS;

  function renderSizeControl(row: PublicBriefRowDraft, idx: number) {
    const isRowCustom =
      row.overrideSize &&
      !isVideo &&
      row.sizeSelect === CUSTOM_IMAGE_RATIO_OPTION;
    const numW = Number(row.customWidth);
    const numH = Number(row.customHeight);
    const rowRatioHint =
      isRowCustom &&
      Number.isFinite(numW) &&
      Number.isFinite(numH) &&
      numW > 0 &&
      numH > 0
        ? computeAspectRatioText(numW, numH)
        : "";

    return (
      <div className="space-y-1.5">
        <select
          data-testid={`public-brief-size-mode-${idx}`}
          value={row.overrideSize ? row.sizeSelect : "__INHERIT__"}
          onChange={(e) => {
            const val = e.target.value;
            if (val === "__INHERIT__") {
              onUpdateRow(row.id, { overrideSize: false });
            } else {
              onUpdateRow(row.id, { overrideSize: true, sizeSelect: val });
            }
          }}
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
        >
          <option value="__INHERIT__">
            Theo mục 01 ({defaultSizeSpec || "Mặc định"})
          </option>
          {ratioOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        {isRowCustom && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-1.5 space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <input
                type="number"
                min={1}
                max={50000}
                step="any"
                data-testid={`public-brief-custom-w-${idx}`}
                value={row.customWidth}
                onChange={(e) =>
                  onUpdateRow(row.id, { customWidth: e.target.value })
                }
                placeholder="Rộng"
                className="w-14 rounded border border-amber-300 bg-white px-1.5 py-1 text-[11px] font-bold"
              />
              <span className="font-bold text-amber-700 text-xs">×</span>
              <input
                type="number"
                min={1}
                max={50000}
                step="any"
                data-testid={`public-brief-custom-h-${idx}`}
                value={row.customHeight}
                onChange={(e) =>
                  onUpdateRow(row.id, { customHeight: e.target.value })
                }
                placeholder="Cao"
                className="w-14 rounded border border-amber-300 bg-white px-1.5 py-1 text-[11px] font-bold"
              />
              <select
                data-testid={`public-brief-custom-unit-${idx}`}
                value={row.customUnit}
                onChange={(e) =>
                  onUpdateRow(row.id, {
                    customUnit: e.target.value as CustomDimensionUnit,
                  })
                }
                className="rounded border border-amber-300 bg-white px-1 py-1 text-[11px] font-bold"
              >
                <option value="px">px</option>
                <option value="cm">cm</option>
                <option value="mm">mm</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  onUpdateRow(row.id, {
                    customWidth: row.customHeight,
                    customHeight: row.customWidth,
                  })
                }
                title="Đảo Ngang ↔ Dọc"
                className="p-1 rounded border border-amber-300 bg-white text-amber-800 cursor-pointer"
              >
                <ArrowLeftRight className="w-3 h-3" />
              </button>
            </div>
            {rowRatioHint && (
              <div className="text-[10px] font-bold text-amber-900">
                Tỷ lệ ~{rowRatioHint}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <section
      data-testid="public-brief-section-2"
      className="rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 space-y-3"
    >
      {/* Header Phần 02 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 text-xs font-black flex items-center justify-center shrink-0">
            02
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-extrabold text-slate-900">
                Chi tiết từng {unitName}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">
                <Layers className="w-3 h-3" />
                {rows.length} {unitName}
                {filledCount > 0 ? ` • Đã nhập ${filledCount}` : ""}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Nhập từng {unitName} theo 6 cột chuẩn — số lượng đơn tự động tính theo số
              dòng và đổ thẳng vào bảng Brief cho Designer.
            </p>
          </div>
        </div>

        {rows.length < 20 && (
          <button
            type="button"
            data-testid="public-brief-add-row-btn"
            onClick={onAddRow}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm {unitName} (#{rows.length + 1})
          </button>
        )}
      </div>

      {/* Bảng 6 cột cho Desktop (lg+) */}
      <div className="hidden lg:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              <th className="py-2.5 px-2.5 w-12 text-center">#</th>
              <th className="py-2.5 px-2.5 w-[180px]">Kích thước</th>
              <th className="py-2.5 px-2.5 min-w-[170px]">Text chính</th>
              <th className="py-2.5 px-2.5 min-w-[160px]">Text phụ</th>
              <th className="py-2.5 px-2.5 min-w-[165px]">Hình ảnh minh họa</th>
              <th className="py-2.5 px-2.5 min-w-[155px]">Ref</th>
              <th className="py-2.5 px-2.5 min-w-[140px]">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, idx) => (
              <tr
                key={row.id}
                data-testid={`public-brief-row-${idx}`}
                className="align-top hover:bg-slate-50/50"
              >
                <td className="py-2.5 px-2 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="inline-flex items-center justify-center rounded-lg bg-[#0B2545] text-amber-300 px-2 py-0.5 text-[11px] font-black">
                      #{idx + 1}
                    </span>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemoveRow(row.id)}
                        title={`Xóa ${unitName} #${idx + 1}`}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>

                <td className="py-2.5 px-2">{renderSizeControl(row, idx)}</td>

                <td className="py-2.5 px-2">
                  <textarea
                    rows={3}
                    data-testid={`public-brief-main-text-${idx}`}
                    value={row.mainText}
                    onChange={(e) =>
                      onUpdateRow(row.id, { mainText: e.target.value })
                    }
                    placeholder="Tiêu đề / chữ nổi bật nhất..."
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </td>

                <td className="py-2.5 px-2">
                  <textarea
                    rows={3}
                    data-testid={`public-brief-sub-text-${idx}`}
                    value={row.subText}
                    onChange={(e) =>
                      onUpdateRow(row.id, { subText: e.target.value })
                    }
                    placeholder="Mô tả phụ, thời gian, CTA..."
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </td>

                <td className="py-2.5 px-2">
                  <textarea
                    rows={3}
                    data-testid={`public-brief-illustration-${idx}`}
                    value={row.illustration}
                    onChange={(e) =>
                      onUpdateRow(row.id, { illustration: e.target.value })
                    }
                    placeholder="Hình SP, người mẫu, bố cục..."
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </td>

                <td className="py-2.5 px-2">
                  <textarea
                    rows={3}
                    data-testid={`public-brief-ref-${idx}`}
                    value={row.ref}
                    onChange={(e) =>
                      onUpdateRow(row.id, { ref: e.target.value })
                    }
                    placeholder="Link mẫu (Drive/Canva/Pinterest) hoặc mô tả ref..."
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </td>

                <td className="py-2.5 px-2">
                  <textarea
                    rows={3}
                    data-testid={`public-brief-note-${idx}`}
                    value={row.note}
                    onChange={(e) =>
                      onUpdateRow(row.id, { note: e.target.value })
                    }
                    placeholder="Lưu ý riêng..."
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Dạng thẻ xếp dọc cho Mobile / Tablet (< lg) */}
      <div className="lg:hidden space-y-2.5">
        {rows.map((row, idx) => (
          <div
            key={row.id}
            data-testid={`public-brief-mobile-row-${idx}`}
            className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#0B2545] text-amber-300 px-2.5 py-0.5 text-[11px] font-black">
                {isVideo ? `Video #${idx + 1}` : `Ảnh #${idx + 1}`}
              </span>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveRow(row.id)}
                  className="inline-flex items-center gap-1 rounded-lg text-rose-600 hover:bg-rose-50 px-2 py-1 text-[11px] font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Kích thước
              </label>
              {renderSizeControl(row, idx)}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Text chính
                </label>
                <textarea
                  rows={2}
                  value={row.mainText}
                  onChange={(e) =>
                    onUpdateRow(row.id, { mainText: e.target.value })
                  }
                  placeholder="Tiêu đề / chữ nổi bật nhất..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Text phụ
                </label>
                <textarea
                  rows={2}
                  value={row.subText}
                  onChange={(e) =>
                    onUpdateRow(row.id, { subText: e.target.value })
                  }
                  placeholder="Mô tả phụ, thời gian, CTA..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Hình ảnh minh họa
              </label>
              <textarea
                rows={2}
                value={row.illustration}
                onChange={(e) =>
                  onUpdateRow(row.id, { illustration: e.target.value })
                }
                placeholder="Hình SP, người mẫu, bố cục..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Ref
                </label>
                <input
                  type="text"
                  value={row.ref}
                  onChange={(e) => onUpdateRow(row.id, { ref: e.target.value })}
                  placeholder="Link mẫu (Drive/Canva) hoặc mô tả ref..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Note
                </label>
                <input
                  type="text"
                  value={row.note}
                  onChange={(e) => onUpdateRow(row.id, { note: e.target.value })}
                  placeholder="Lưu ý riêng..."
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {rows.length < 20 && (
        <button
          type="button"
          onClick={onAddRow}
          className="w-full sm:w-auto rounded-xl border border-dashed border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-700 px-3.5 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Thêm {unitName} (#{rows.length + 1})
        </button>
      )}
    </section>
  );
}
