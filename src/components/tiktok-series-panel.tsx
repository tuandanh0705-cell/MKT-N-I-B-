"use client";

import { useMemo, useState } from "react";
import {
  Check,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  SAMPLE_TIKTOK_SERIES,
  getSeriesBadgeClass,
  getTikTokOptions,
  makeTikTokSeriesId,
  normalizeTikTokEpisodeMeta,
  normalizeTikTokSeriesList,
  type TikTokSeriesItem,
} from "@/lib/tiktok-plan";
import { ConfirmDeleteModal } from "@/components/confirm-delete-modal";
import { useToast } from "@/components/toast-provider";
import { isImeComposingKeyEvent } from "@/lib/ime";
import type { SimpleProject, TaskItem } from "@/types/crm";

interface TikTokSeriesPanelProps {
  project: SimpleProject;
  tiktokTasks: TaskItem[];
  onProjectUpdated: (updated: Partial<SimpleProject>) => void;
  onCreateEpisodeForSeries: (series: TikTokSeriesItem) => void;
  onJumpToSeriesEpisodes: (seriesId: string) => void;
}

const EMPTY_FORM = {
  name: "",
  industries: [] as string[],
  persona: "",
  insight: "",
  priceAnchor: "",
  refUrl: "",
};

function IndustryMultiPicker({
  options,
  selected,
  onChange,
  onAddNewOption,
}: {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  onAddNewOption?: (val: string) => void;
}) {
  const [customInput, setCustomInput] = useState("");
  const allOptions = useMemo(() => {
    const out = [...options];
    for (const s of selected) {
      if (!out.some((o) => o.toLowerCase() === s.toLowerCase())) {
        out.push(s);
      }
    }
    return out;
  }, [options, selected]);

  function toggle(val: string) {
    const exists = selected.some((s) => s.toLowerCase() === val.toLowerCase());
    if (exists) {
      onChange(selected.filter((s) => s.toLowerCase() !== val.toLowerCase()));
    } else {
      onChange([...selected, val]);
    }
  }

  function addCustom() {
    const cleaned = customInput.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!cleaned) return;
    if (!selected.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
      onChange([...selected, cleaned]);
    }
    onAddNewOption?.(cleaned);
    setCustomInput("");
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {allOptions.map((opt) => {
          const active = selected.some(
            (s) => s.toLowerCase() === opt.toLowerCase()
          );
          return (
            <button
              key={opt}
              type="button"
              data-testid={`series-industry-chip-${opt}`}
              onClick={() => toggle(opt)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                active
                  ? "border-violet-600 bg-violet-600 text-white shadow-2xs"
                  : "border-slate-200 bg-white hover:bg-violet-50 text-slate-700"
              }`}
            >
              {active && <Check className="w-3 h-3" />}
              {opt}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isImeComposingKeyEvent(e)) {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Hoặc gõ thêm ngành mới + Enter..."
          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs focus:border-violet-500 focus:outline-none"
        />
        <button
          type="button"
          disabled={!customInput.trim()}
          onClick={addCustom}
          className="rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 disabled:opacity-45 text-violet-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
        >
          + Thêm ngành
        </button>
      </div>
    </div>
  );
}

export function TikTokSeriesPanel({
  project,
  tiktokTasks,
  onProjectUpdated,
  onCreateEpisodeForSeries,
  onJumpToSeriesEpisodes,
}: TikTokSeriesPanelProps) {
  const { showToast } = useToast();
  const tiktokOptions = getTikTokOptions(project.overviewJson);

  const [prevMatrixJson, setPrevMatrixJson] = useState(
    project.contentMatrixJson
  );
  const [seriesList, setSeriesList] = useState<TikTokSeriesItem[]>(() =>
    normalizeTikTokSeriesList(project.contentMatrixJson)
  );
  if (prevMatrixJson !== project.contentMatrixJson) {
    setPrevMatrixJson(project.contentMatrixJson);
    setSeriesList(normalizeTikTokSeriesList(project.contentMatrixJson));
  }

  const [searchQuery, setSearchQuery] = useState("");
  const [industryFilter, setIndustryFilter] = useState("ALL");
  const [saving, setSaving] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<TikTokSeriesItem | null>(null);

  // Tự động đếm số tập thật thuộc từng Series
  const episodeStatsBySeriesId = useMemo(() => {
    const map = new Map<string, { total: number; aired: number }>();
    for (const t of tiktokTasks) {
      if (t.archivedAt) continue;
      const meta = normalizeTikTokEpisodeMeta(t.tiktokMetaJson);
      const sid = meta.seriesId;
      if (!sid) continue;
      const cur = map.get(sid) ?? { total: 0, aired: 0 };
      cur.total += 1;
      if (t.isAired || t.status === "PUBLISHED") {
        cur.aired += 1;
      }
      map.set(sid, cur);
    }
    return map;
  }, [tiktokTasks]);

  const filteredSeries = useMemo(() => {
    return seriesList.filter((s) => {
      if (
        industryFilter !== "ALL" &&
        !s.industries.some(
          (ind) => ind.toLowerCase() === industryFilter.toLowerCase()
        )
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.persona.toLowerCase().includes(q) ||
          s.insight.toLowerCase().includes(q) ||
          s.priceAnchor.toLowerCase().includes(q) ||
          s.industries.some((i) => i.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [seriesList, industryFilter, searchQuery]);

  async function persistSeriesList(
    nextList: TikTokSeriesItem[],
    toastMsg?: string
  ) {
    setSeriesList(nextList);
    setSaving(true);
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          contentMatrixJson: {
            tiktokSeries: nextList,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được danh sách Series.", "error");
        return false;
      }
      onProjectUpdated({ contentMatrixJson: data.project.contentMatrixJson });
      if (toastMsg) showToast(toastMsg);
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function appendIndustryOption(newIndustry: string) {
    if (
      tiktokOptions.industries.some(
        (x) => x.toLowerCase() === newIndustry.toLowerCase()
      )
    ) {
      return;
    }
    const nextIndustries = [...tiktokOptions.industries, newIndustry];
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: project.id,
          overviewJson: { tiktokIndustries: nextIndustries },
        }),
      });
      const data = await res.json();
      if (res.ok) {
        onProjectUpdated({ overviewJson: data.project.overviewJson });
      }
    } catch {
      // Giữ nguyên nếu lỗi mạng nhẹ
    }
  }

  function openCreateForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEditForm(item: TikTokSeriesItem) {
    setEditingId(item.id);
    setForm({
      name: item.name,
      industries: [...item.industries],
      persona: item.persona,
      insight: item.insight,
      priceAnchor: item.priceAnchor,
      refUrl: item.refUrl,
    });
    setFormOpen(true);
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      showToast("Vui lòng nhập tên Series.", "error");
      return;
    }

    const payloadItem: TikTokSeriesItem = {
      id: editingId || makeTikTokSeriesId(),
      name: cleanName,
      industries: form.industries,
      persona: form.persona.trim(),
      insight: form.insight.trim(),
      priceAnchor: form.priceAnchor.trim(),
      refUrl: form.refUrl.trim(),
    };

    const nextList = editingId
      ? seriesList.map((s) => (s.id === editingId ? payloadItem : s))
      : [...seriesList, payloadItem];

    const ok = await persistSeriesList(
      nextList,
      editingId
        ? `Đã cập nhật Series "${cleanName}"!`
        : `Đã thêm Series "${cleanName}"!`
    );
    if (ok) {
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
    }
  }

  async function executeDeleteSeries(item: TikTokSeriesItem) {
    const nextList = seriesList.filter((s) => s.id !== item.id);
    const ok = await persistSeriesList(nextList, `Đã gỡ Series "${item.name}".`);
    if (ok) setDeleteTarget(null);
  }

  async function handleLoadSampleSeries() {
    const starter: TikTokSeriesItem[] = SAMPLE_TIKTOK_SERIES.map((s, idx) => ({
      ...s,
      id: `tts-sample-${Date.now()}-${idx}`,
    }));
    await persistSeriesList(
      [...seriesList, ...starter],
      `Đã nạp ${starter.length} Series mẫu TikTok!`
    );
  }

  return (
    <div data-testid="tiktok-series-panel" className="space-y-4">
      {/* Thanh công cụ Danh sách Series */}
      <div className="bg-white rounded-2xl border-2 border-violet-200/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-600" />
              Danh sách Series TikTok ({filteredSeries.length})
            </h2>
            <p className="text-xs text-slate-500">
              Định hình từng tuyến Series (chọn nhiều Ngành, Nhân vật giả định, Insight, Mốc định vị giá) — Số tập tự động đếm theo Kế hoạch nội dung.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {seriesList.length === 0 && (
              <button
                type="button"
                data-testid="load-sample-series-btn"
                disabled={saving}
                onClick={() => void handleLoadSampleSeries()}
                className="rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Nạp 5 Series mẫu
              </button>
            )}
            <button
              type="button"
              data-testid="add-tiktok-series-btn"
              onClick={() => (formOpen && !editingId ? setFormOpen(false) : openCreateForm())}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm Series mới
            </button>
          </div>
        </div>

        {/* Form thêm / sửa Series */}
        {formOpen && (
          <form
            data-testid="tiktok-series-form"
            onSubmit={handleSaveForm}
            className="rounded-2xl border-2 border-violet-200 bg-violet-50/40 p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-violet-950">
                {editingId ? "✏️ Chỉnh sửa Series" : "➕ Thêm Series TikTok mới"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tên Series <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  data-testid="series-name-input"
                  value={form.name}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="VD: Nhật ký mẹ bỉm lên sàn, Xưởng nhỏ đơn xa..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mốc định vị giá / Giá trị
                </label>
                <input
                  type="text"
                  data-testid="series-price-input"
                  value={form.priceAnchor}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, priceAnchor: e.target.value }))
                  }
                  placeholder="VD: Gói khởi đầu 2–5tr / Định vị đặc sản cao cấp..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Ngành hàng (chọn cùng lúc nhiều lựa chọn)
              </label>
              <IndustryMultiPicker
                options={tiktokOptions.industries}
                selected={form.industries}
                onChange={(next) => setForm((p) => ({ ...p, industries: next }))}
                onAddNewOption={(v) => void appendIndustryOption(v)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nhân vật giả định (Persona / VJ)
                </label>
                <textarea
                  rows={2}
                  data-testid="series-persona-input"
                  value={form.persona}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, persona: e.target.value }))
                  }
                  placeholder="VD: Mẹ bỉm 26–32 tuổi vừa chăm con vừa tập bán online tại nhà..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Insight / Nỗi lo cốt lõi
                </label>
                <textarea
                  rows={2}
                  data-testid="series-insight-input"
                  value={form.insight}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, insight: e.target.value }))
                  }
                  placeholder="VD: Ít vốn, sợ ôm hàng tồn, không biết quay dựng..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Ref (Link kênh / Video tham khảo)
              </label>
              <input
                type="text"
                data-testid="series-ref-input"
                value={form.refUrl}
                onChange={(e) =>
                  setForm((p) => ({ ...p, refUrl: e.target.value }))
                }
                placeholder="https://www.tiktok.com/@... hoặc ghi chú phong cách tham khảo"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                data-testid="save-tiktok-series-btn"
                disabled={saving}
                className="rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-4 py-1.5 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving
                  ? "Đang lưu..."
                  : editingId
                    ? "Cập nhật Series"
                    : "Lưu Series"}
              </button>
            </div>
          </form>
        )}

        {/* Thanh tìm kiếm & lọc ngành */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên Series, nhân vật, insight..."
              className="w-full h-9 rounded-xl border border-slate-200 pl-8 pr-3 text-xs"
            />
          </div>
          <select
            value={industryFilter}
            onChange={(e) => setIndustryFilter(e.target.value)}
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
          >
            <option value="ALL">Tất cả ngành hàng</option>
            {tiktokOptions.industries.map((ind) => (
              <option key={ind} value={ind}>
                Ngành: {ind}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Empty state */}
      {filteredSeries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">
            {seriesList.length === 0
              ? "Chưa có Series TikTok nào cho dự án này"
              : "Không có Series nào khớp bộ lọc hiện tại"}
          </p>
          <p className="text-xs text-slate-500">
            Bấm <strong>Thêm Series mới</strong> hoặc <strong>Nạp 5 Series mẫu</strong> để khởi tạo nhanh tuyến nội dung TikTok.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {filteredSeries.map((s, idx) => {
              const stats = episodeStatsBySeriesId.get(s.id) ?? {
                total: 0,
                aired: 0,
              };
              return (
                <div
                  key={s.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          #{idx + 1}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${getSeriesBadgeClass(
                            s.name
                          )}`}
                        >
                          {s.name}
                        </span>
                      </div>
                      {s.industries.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {s.industries.map((ind) => (
                            <span
                              key={ind}
                              className="rounded-md bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
                            >
                              {ind}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpToSeriesEpisodes(s.id)}
                      className="rounded-lg bg-slate-900 text-amber-300 px-2 py-1 text-[11px] font-extrabold shrink-0 cursor-pointer"
                    >
                      {stats.total} tập
                    </button>
                  </div>
                  {s.persona && (
                    <p className="text-slate-700">
                      <strong className="text-slate-900">Nhân vật:</strong>{" "}
                      {s.persona}
                    </p>
                  )}
                  {s.insight && (
                    <p className="text-slate-700">
                      <strong className="text-slate-900">Insight:</strong>{" "}
                      {s.insight}
                    </p>
                  )}
                  {s.priceAnchor && (
                    <p className="text-slate-600">
                      <strong className="text-slate-800">Định vị giá:</strong>{" "}
                      {s.priceAnchor}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onCreateEpisodeForSeries(s)}
                      className="rounded-lg bg-blue-600 text-white px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Thêm tập
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(s)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-left">
                    <th className="px-3 py-2.5 w-[44px] text-center">STT</th>
                    <th className="px-3 py-2.5 w-[180px]">Series</th>
                    <th className="px-3 py-2.5 w-[180px]">Ngành (chọn nhiều)</th>
                    <th className="px-3 py-2.5 w-[190px]">Nhân vật giả định</th>
                    <th className="px-3 py-2.5">Insight / Nỗi lo</th>
                    <th className="px-3 py-2.5 w-[150px]">Mốc định vị giá</th>
                    <th className="px-3 py-2.5 w-[110px]">Ref</th>
                    <th className="px-3 py-2.5 w-[96px] text-center">Số tập</th>
                    <th className="px-3 py-2.5 w-[155px] text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSeries.map((s, idx) => {
                    const stats = episodeStatsBySeriesId.get(s.id) ?? {
                      total: 0,
                      aired: 0,
                    };
                    const isHttpRef = /^https?:\/\//i.test(s.refUrl);
                    return (
                      <tr
                        key={s.id}
                        data-testid={`tiktok-series-row-${idx + 1}`}
                        className="align-top hover:bg-violet-50/25 transition"
                      >
                        <td className="px-3 py-3 text-center font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-extrabold ${getSeriesBadgeClass(
                              s.name
                            )}`}
                          >
                            {s.name}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          {s.industries.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {s.industries.map((ind) => (
                                <span
                                  key={ind}
                                  className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-700"
                                >
                                  {ind}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Chưa chọn</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-700 whitespace-pre-line leading-relaxed">
                          {s.persona || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-3 py-3 text-slate-700 whitespace-pre-line leading-relaxed">
                          {s.insight || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-3 py-3 text-slate-700 font-semibold">
                          {s.priceAnchor || <span className="text-slate-400 font-normal">—</span>}
                        </td>
                        <td className="px-3 py-3">
                          {s.refUrl ? (
                            isHttpRef ? (
                              <a
                                href={s.refUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 px-2 py-1 text-[11px] font-bold"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Mở Ref
                              </a>
                            ) : (
                              <span className="text-slate-600 break-words">
                                {s.refUrl}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => onJumpToSeriesEpisodes(s.id)}
                            title="Bấm để lọc các tập thuộc Series này trong Kế hoạch nội dung"
                            className="inline-flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 px-2.5 py-1 cursor-pointer transition"
                          >
                            <span className="text-sm font-black text-slate-900">
                              {stats.total}
                            </span>
                            <span className="text-[10px] font-semibold text-emerald-700">
                              {stats.aired} đã Air
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              data-testid={`series-add-episode-btn-${idx + 1}`}
                              onClick={() => onCreateEpisodeForSeries(s)}
                              className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Plus className="w-3 h-3" />
                              Thêm tập
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditForm(s)}
                              title="Chỉnh sửa Series"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              title="Xóa Series"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        loading={saving}
        itemName={deleteTarget ? `Series "${deleteTarget.name}"` : ""}
        description="Các tập đã tạo vẫn được giữ nguyên trong Kế hoạch nội dung, chỉ gỡ khỏi danh sách Series này."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void executeDeleteSeries(deleteTarget);
        }}
      />
    </div>
  );
}
