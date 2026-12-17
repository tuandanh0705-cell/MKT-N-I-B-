"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { LogPose3DIcon } from "@/components/pirate-art";
import { useToast } from "@/components/toast-provider";
import type { CheckinItem } from "@/types/crm";

export interface TodayPlanCheckinSummary {
  total: number;
  inProgress: number;
  waitingApproval: number;
  done: number;
  titles: string[];
}

interface CheckinWidgetProps {
  todayDate: string;
  initialCheckin: CheckinItem | null;
  todayPlanSummary?: TodayPlanCheckinSummary;
  variant?: "card" | "inline";
  onStatusChange?: (status: "ON_TRACK" | "AT_RISK" | "DONE_TODAY") => void;
}

export function CheckinWidget({
  todayDate,
  initialCheckin,
  todayPlanSummary,
  variant = "card",
  onStatusChange,
}: CheckinWidgetProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [checkin, setCheckin] = useState<CheckinItem | null>(initialCheckin);
  const [note, setNote] = useState(initialCheckin?.note || "");
  const [expanded, setExpanded] = useState(!initialCheckin);
  const [showRiskInput, setShowRiskInput] = useState(
    initialCheckin?.status === "AT_RISK"
  );
  const [saving, setSaving] = useState(false);

  async function submitCheckin(
    status: "ON_TRACK" | "AT_RISK" | "DONE_TODAY",
    overrideNote?: string
  ) {
    const effectiveNote = overrideNote !== undefined ? overrideNote : note;
    if (status === "AT_RISK" && !effectiveNote.trim()) {
      setShowRiskInput(true);
      showToast("Nhập ngắn lý do gặp sóng lớn để Thuyền trưởng hỗ trợ nhé.", "info");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/checkins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, note: effectiveNote }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu báo cáo ra khơi.", "error");
      } else {
        setCheckin(data.checkin);
        setShowRiskInput(status === "AT_RISK");
        if (status !== "AT_RISK") setExpanded(false);
        onStatusChange?.(status);
        showToast(
          status === "AT_RISK"
            ? "Ốc sên Den Den Mushi đã báo động tới Thuyền trưởng!"
            : "Đã điểm danh ra khơi hôm nay thành công!",
          status === "AT_RISK" ? "info" : "success"
        );
        router.refresh();
      }
    } catch {
      showToast("Lỗi kết nối khi Check-in.", "error");
    } finally {
      setSaving(false);
    }
  }

  const planPercent =
    todayPlanSummary && todayPlanSummary.total > 0
      ? Math.round((todayPlanSummary.done / todayPlanSummary.total) * 100)
      : 0;

  const statusBadge = checkin ? (
    <span
      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shadow-2xs ${
        checkin.status === "AT_RISK"
          ? "bg-rose-100 text-rose-700"
          : checkin.status === "DONE_TODAY"
            ? "bg-emerald-100 text-emerald-700"
            : "bg-sky-100 text-sky-800"
      }`}
    >
      {checkin.status === "AT_RISK"
        ? "🌊 Gặp sóng lớn"
        : checkin.status === "DONE_TODAY"
          ? "⚓ Đã cập bến"
          : "⛵ Thuận buồm"}
    </span>
  ) : null;

  function triggerOnTrack() {
    let autoSummary: string | undefined;
    if (
      !note.trim() &&
      todayPlanSummary &&
      todayPlanSummary.titles.length > 0
    ) {
      autoSummary = `Hôm nay (${todayPlanSummary.total} việc): ${todayPlanSummary.titles
        .slice(0, 3)
        .join("; ")}${todayPlanSummary.titles.length > 3 ? "..." : ""}`;
      setNote(autoSummary);
    }
    void submitCheckin("ON_TRACK", autoSummary);
  }

  if (variant === "inline") {
    return (
      <>
        <div className="order-2 flex flex-wrap items-center gap-1.5">
          {checkin && !expanded ? (
            <>
              {statusBadge}
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="rounded-xl border border-slate-200/90 bg-white/90 hover:bg-blue-50 hover:border-blue-200 px-2 py-1 text-[11px] font-bold text-slate-600 transition cursor-pointer"
              >
                Đổi
              </button>
            </>
          ) : (
            <>
              <span className="hidden xl:inline text-[11px] font-bold text-slate-400 mr-0.5">
                Điểm danh:
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={triggerOnTrack}
                className="clay-kpi-sky hover:brightness-[0.98] text-blue-900 rounded-xl px-2.5 py-1 text-[11.5px] font-extrabold transition cursor-pointer"
              >
                ⛵ Thuận buồm
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowRiskInput((v) => !v)}
                className={`clay-kpi-peach hover:brightness-[0.98] text-rose-800 rounded-xl px-2.5 py-1 text-[11.5px] font-extrabold transition cursor-pointer ${
                  showRiskInput ? "ring-2 ring-rose-300" : ""
                }`}
              >
                🌊 Sóng lớn
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitCheckin("DONE_TODAY")}
                className="clay-kpi-mint hover:brightness-[0.98] text-emerald-900 rounded-xl px-2.5 py-1 text-[11.5px] font-extrabold transition cursor-pointer"
              >
                ⚓ Cập bến
              </button>
              {checkin && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    setShowRiskInput(false);
                  }}
                  className="text-[11px] font-semibold text-slate-400 hover:text-slate-700 px-1 cursor-pointer"
                >
                  Đóng
                </button>
              )}
            </>
          )}
        </div>

        {showRiskInput && (
          <div className="order-4 basis-full pt-2 mt-0.5 border-t border-amber-200/70 space-y-1.5">
            {todayPlanSummary && todayPlanSummary.titles.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setNote(
                    `Cần hỗ trợ tiến độ hôm nay (${todayPlanSummary.titles
                      .slice(0, 2)
                      .join(", ")}): `
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Chèn nhanh tên việc từ To-Do hôm nay
              </button>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nhập lý do gặp sóng lớn để Thuyền trưởng hỗ trợ..."
                className="flex-1 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => submitCheckin("AT_RISK")}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer"
              >
                🐌 Báo Leader
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (checkin && !expanded) {
    return (
      <div className="w-full clay-card rounded-[20px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <LogPose3DIcon className="w-6 h-6 shrink-0" />
          <span className="font-display text-xs sm:text-sm font-black text-slate-900">
            Điểm danh {todayDate}:
          </span>
          {statusBadge}
          {todayPlanSummary && todayPlanSummary.total > 0 && (
            <span className="text-xs font-semibold text-slate-600">
              • Kế hoạch: {todayPlanSummary.done}/{todayPlanSummary.total} xong ({planPercent}%)
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="rounded-xl border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition cursor-pointer shrink-0"
        >
          Đổi trạng thái
        </button>
      </div>
    );
  }

  return (
    <div className="w-full h-full clay-card rounded-[24px] px-4 py-3.5 sm:px-5 flex flex-col justify-center">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-2xl clay-kpi-sky flex items-center justify-center shrink-0">
            <LogPose3DIcon className="w-9 h-9" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display text-sm sm:text-base font-black text-slate-900">
                Điểm danh ra khơi sáng ({todayDate})
              </span>
              {statusBadge}
              {checkin && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    setShowRiskInput(false);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Thu gọn
                </button>
              )}
            </div>
            <p className="text-xs text-slate-600 font-medium">
              {todayPlanSummary && todayPlanSummary.total > 0
                ? `Kế hoạch hôm nay: ${todayPlanSummary.total} việc (${todayPlanSummary.inProgress} đang làm • ${todayPlanSummary.waitingApproval} chờ duyệt • ${todayPlanSummary.done} xong)`
                : "Bấm 1 chạm để báo tiến độ đầu ngày cho Leader"}
            </p>
            {todayPlanSummary && todayPlanSummary.total > 0 && (
              <div className="pt-0.5 flex items-center gap-2 max-w-sm">
                <div className="flex-1 h-2.5 rounded-full clay-bar-track overflow-hidden">
                  <div
                    className="h-full rounded-full clay-bar-fill bg-gradient-to-r from-sky-400 via-blue-500 to-emerald-400 transition-all duration-300"
                    style={{ width: `${Math.max(planPercent, todayPlanSummary.done > 0 ? 8 : 0)}%` }}
                  />
                </div>
                <span className="text-[11px] font-black text-blue-700 tabular-nums shrink-0">
                  {planPercent}%
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              let autoSummary: string | undefined;
              if (
                !note.trim() &&
                todayPlanSummary &&
                todayPlanSummary.titles.length > 0
              ) {
                autoSummary = `Hôm nay (${todayPlanSummary.total} việc): ${todayPlanSummary.titles
                  .slice(0, 3)
                  .join("; ")}${
                  todayPlanSummary.titles.length > 3 ? "..." : ""
                }`;
                setNote(autoSummary);
              }
              void submitCheckin("ON_TRACK", autoSummary);
            }}
            className="clay-kpi-sky hover:brightness-[0.98] text-blue-900 rounded-2xl px-3.5 py-2 text-xs font-extrabold transition hover:-translate-y-0.5 cursor-pointer"
          >
            ⛵ Thuận buồm xuôi gió
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => setShowRiskInput((v) => !v)}
            className="clay-kpi-peach hover:brightness-[0.98] text-rose-800 rounded-2xl px-3.5 py-2 text-xs font-extrabold transition hover:-translate-y-0.5 cursor-pointer"
          >
            🌊 Gặp sóng lớn
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => submitCheckin("DONE_TODAY")}
            className="clay-kpi-mint hover:brightness-[0.98] text-emerald-900 rounded-2xl px-3.5 py-2 text-xs font-extrabold transition hover:-translate-y-0.5 cursor-pointer"
          >
            ⚓ Cập bến hôm nay!
          </button>
        </div>
      </div>

      {showRiskInput && (
        <div className="mt-3 pt-3 border-t border-amber-100 space-y-2">
          {todayPlanSummary && todayPlanSummary.titles.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setNote(
                  `Cần hỗ trợ tiến độ hôm nay (${todayPlanSummary.titles
                    .slice(0, 2)
                    .join(", ")}): `
                )
              }
              className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              Chèn nhanh tên việc từ To-Do hôm nay
            </button>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nhập lý do gặp sóng lớn để Thuyền trưởng hỗ trợ..."
              className="flex-1 rounded-xl border border-amber-200 px-3 py-1.5 text-xs focus:border-rose-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => submitCheckin("AT_RISK")}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-1.5 text-xs font-bold shrink-0 cursor-pointer"
            >
              🐌 Gọi Den Den Mushi báo Leader
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
