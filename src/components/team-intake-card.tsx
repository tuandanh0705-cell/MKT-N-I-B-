"use client";

import { useEffect, useState } from "react";
import {
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Power,
  Send,
} from "lucide-react";
import { EXTERNAL_DEPARTMENT_PRESETS } from "@/lib/external-order";
import { useToast } from "@/components/toast-provider";

export function GoogleFormIntakeSetupCard({
  onSimulatedCreated,
}: {
  onSimulatedCreated: () => void;
}) {
  const { showToast } = useToast();
  const [config, setConfig] = useState<{
    endpointUrl: string;
    publicFormUrl: string;
    publicIntakeEnabled: boolean;
    secret: string;
    appsScriptSnippet: string;
  } | null>(null);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [showWebhookSection, setShowWebhookSection] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [simSender, setSimSender] = useState("Anh Minh");
  const [simDept, setSimDept] = useState<string>(EXTERNAL_DEPARTMENT_PRESETS[0]);
  const [simContact, setSimContact] = useState("0912 345 678 (Zalo)");
  const [simTitle, setSimTitle] = useState("Poster sự kiện Hội thảo Khách hàng");
  const [simDueAt, setSimDueAt] = useState("");
  const [sendingSim, setSendingSim] = useState(false);

  useEffect(() => {
    fetch("/api/intake/google-form")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.endpointUrl) setConfig(data);
      })
      .catch(() => {});
  }, []);

  async function togglePublicPortal() {
    if (!config) return;
    setTogglingPublic(true);
    const nextEnabled = !config.publicIntakeEnabled;
    try {
      const res = await fetch("/api/intake/public", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await res.json();
      if (res.ok) {
        setConfig((prev) =>
          prev ? { ...prev, publicIntakeEnabled: data.enabled } : prev
        );
        showToast(
          data.enabled
            ? "Đã MỞ lại Cổng đặt đơn trực tuyến (/order-ngoai)!"
            : "Đã TẠM ĐÓNG Cổng đặt đơn trực tuyến (/order-ngoai)."
        );
      } else {
        showToast(data.error || "Không cập nhật được trạng thái cổng.", "error");
      }
    } finally {
      setTogglingPublic(false);
    }
  }

  async function runTestSimulation(e: React.FormEvent) {
    e.preventDefault();
    setSendingSim(true);
    try {
      const res = await fetch("/api/intake/google-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderName: simSender,
          senderDepartment: simDept,
          senderContact: simContact,
          title: simTitle,
          description: "Test đơn gửi qua Google Form Intake",
          taskType: "MEDIA_IMAGE",
          platform: "Fanpage",
          quantity: 2,
          dueAt: simDueAt || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(
          data.ruleD7Warning
            ? `Đã nhận đơn ${data.task.code} (Cảnh báo: ${data.ruleD7Warning})`
            : `Đã nhận đơn ${data.task.code} vào tab Đơn Ngoài Team!`
        );
        onSimulatedCreated();
      } else {
        showToast(data.error || "Không tạo được đơn thử.", "error");
      }
    } finally {
      setSendingSim(false);
    }
  }

  const publicUrl = config?.publicFormUrl || "/order-ngoai";

  return (
    <div
      data-testid="team-external-intake-card"
      className="bg-white rounded-2xl border-2 border-orange-200/90 shadow-sm p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                📋 Cổng Nhận Order Từ Phòng Ban Khác (Quy tắc D-7)
              </h2>
              {config && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${
                    config.publicIntakeEnabled
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-slate-100 border-slate-300 text-slate-600"
                  }`}
                >
                  {config.publicIntakeEnabled ? "● Đang mở nhận đơn" : "○ Đang tạm đóng"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Gửi link <strong>Form Đặt Đơn trực tiếp</strong> cho Agency, BD, UNI,
              MCN, HR/KT... — không cần đăng nhập, có sẵn chọn kích thước tùy chỉnh, tự
              cảnh báo gấp dưới 7 ngày và cấp mã tra cứu tiến độ tự động.
            </p>
          </div>
        </div>

        {config && (
          <button
            type="button"
            data-testid="toggle-public-intake-btn"
            disabled={togglingPublic}
            onClick={togglePublicPortal}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              config.publicIntakeEnabled
                ? "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                : "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {config.publicIntakeEnabled ? "Tạm đóng cổng" : "Mở lại cổng nhận đơn"}
          </button>
        )}
      </div>

      {/* Khu vực 1: Link Form Đặt Đơn Trực Tuyến (/order-ngoai) */}
      <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-orange-800">
            Link Form Đặt Đơn &amp; Tra Cứu Tiến Độ (Khuyên dùng)
          </div>
          <div className="font-mono text-xs sm:text-sm font-bold text-slate-900 truncate mt-0.5">
            {publicUrl}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const copyTarget =
                config?.publicFormUrl ||
                (typeof window !== "undefined"
                  ? `${window.location.origin}/order-ngoai`
                  : "/order-ngoai");
              navigator.clipboard?.writeText(copyTarget);
              showToast("Đã copy link Form Đặt Đơn (/order-ngoai)!");
            }}
            className="rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy link gửi phòng ban
          </button>
          <a
            href="/order-ngoai"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-orange-300 bg-white hover:bg-orange-100 text-orange-900 px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            Mở xem Form
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Khu vực 2: Kết nối Google Form Webhook (tùy chọn nâng cao) */}
      <div className="pt-2 border-t border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Tích hợp Google Form Webhook (Tùy chọn nếu vẫn muốn dùng Google Form)</span>
          </div>
          <button
            type="button"
            onClick={() => setShowWebhookSection((v) => !v)}
            className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 px-2.5 py-1 text-xs font-bold cursor-pointer"
          >
            {showWebhookSection ? "Ẩn cấu hình Google Form" : "Mở cấu hình Google Form"}
          </button>
        </div>

        {showWebhookSection && (
          <div className="space-y-3 pt-1">
            {config && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Webhook Endpoint URL
                    </div>
                    <div className="font-mono text-slate-800 truncate">
                      {config.endpointUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(config.endpointUrl);
                      showToast("Đã copy URL Google Form Webhook!");
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Header Bí Mật (x-intake-secret)
                    </div>
                    <div className="font-mono text-slate-800 truncate">
                      {config.secret}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(config.secret);
                      showToast("Đã copy Intake Secret!");
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {config && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowScript((v) => !v)}
                  className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  {showScript
                    ? "Ẩn mã Apps Script (Code.gs)"
                    : "Xem mã Apps Script kết nối Google Form (Code.gs)"}
                </button>
              </div>
            )}

            {showScript && config && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Dán vào Google Form → Trình chỉnh sửa tập lệnh (Apps Script) → Cài
                    Trigger &ldquo;Khi gửi biểu mẫu&rdquo;:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(config.appsScriptSnippet);
                      showToast("Đã copy code Apps Script!");
                    }}
                    className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy Code.gs
                  </button>
                </div>
                <pre className="rounded-xl bg-slate-900 text-amber-200 p-3 overflow-x-auto text-[11px] font-mono">
                  {config.appsScriptSnippet}
                </pre>
              </div>
            )}

            <form
              onSubmit={runTestSimulation}
              className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">
                  Người gửi thử
                </label>
                <input
                  type="text"
                  required
                  value={simSender}
                  onChange={(e) => setSimSender(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">
                  Phòng ban
                </label>
                <input
                  type="text"
                  value={simDept}
                  onChange={(e) => setSimDept(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">
                  Liên hệ
                </label>
                <input
                  type="text"
                  value={simContact}
                  onChange={(e) => setSimContact(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">
                  Tiêu đề yêu cầu
                </label>
                <input
                  type="text"
                  required
                  value={simTitle}
                  onChange={(e) => setSimTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">
                  Ngày cần hàng
                </label>
                <input
                  type="date"
                  value={simDueAt}
                  onChange={(e) => setSimDueAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={sendingSim}
                  className="w-full rounded-xl bg-orange-600 hover:bg-orange-700 text-white py-2 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingSim ? "Đang gửi..." : "Gửi Test Đơn"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
