"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ShieldCheck, Lock, Mail, ArrowRight, Anchor } from "lucide-react";
import {
  LogPose3DIcon,
  PirateAvatar,
  StrawHatLogo,
  SunnyShipIllustration,
} from "@/components/pirate-art";

const Pirate3DSoloStage = dynamic(
  () =>
    import("@/components/pirate-3d-stage").then((m) => m.Pirate3DSoloStage),
  { ssr: false }
);

const DEMO_ACCOUNTS = [
  {
    name: "Hương",
    email: "huong.leader@metaecom.vn",
    tag: "👒 Luffy",
    scope: "LEADER",
    hex: "#0f172a",
    color: "bg-amber-400/20 text-amber-200 border-amber-400/40",
  },
  {
    name: "Thảo",
    email: "thao@metaecom.vn",
    tag: "🧭 Nami",
    scope: "CONTENT",
    hex: "#7c3aed",
    color: "bg-violet-500/20 text-violet-200 border-violet-400/40",
  },
  {
    name: "Lâm",
    email: "lam@metaecom.vn",
    tag: "⚔️ Zoro",
    scope: "CONTENT_DESIGN",
    hex: "#2563eb",
    color: "bg-sky-500/20 text-sky-200 border-sky-400/40",
  },
  {
    name: "Vy",
    email: "vy@metaecom.vn",
    tag: "🌸 Robin",
    scope: "CONTENT_EDIT",
    hex: "#db2777",
    color: "bg-pink-500/20 text-pink-200 border-pink-400/40",
  },
  {
    name: "Cảnh",
    email: "canh@metaecom.vn",
    tag: "🍳 Sanji",
    scope: "CONTENT_EDIT",
    hex: "#0891b2",
    color: "bg-cyan-500/20 text-cyan-200 border-cyan-400/40",
  },
  {
    name: "Mai",
    email: "mai@metaecom.vn",
    tag: "🎨 Mai",
    scope: "MEDIA_DESIGN",
    hex: "#e11d48",
    color: "bg-rose-500/20 text-rose-200 border-rose-400/40",
  },
  {
    name: "Hoàng",
    email: "hoang@metaecom.vn",
    tag: "🎯 Usopp",
    scope: "MEDIA_VIDEO",
    hex: "#ea580c",
    color: "bg-orange-500/20 text-orange-200 border-orange-400/40",
  },
  {
    name: "Tuns",
    email: "tuan.web@metaecom.vn",
    tag: "⚙️ Franky",
    scope: "WEB_ADS",
    hex: "#059669",
    color: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  {
    name: "Tuấn 2k8",
    email: "tuan.support@metaecom.vn",
    tag: "🩺 Chopper",
    scope: "SUPPORT",
    hex: "#65a30d",
    color: "bg-lime-500/20 text-lime-200 border-lime-400/40",
  },
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewAccount, setPreviewAccount] = useState(DEMO_ACCOUNTS[0]);
  const [previewNonce, setPreviewNonce] = useState(0);

  const showDemoAccounts = process.env.NEXT_PUBLIC_HIDE_DEMO_USERS !== "true";

  async function submitLogin(loginEmail: string, loginPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập thất bại.");
        setLoading(false);
        return;
      }

      const target = data.user?.role === "LEADER" ? "/leader" : "/my-work";
      window.location.replace(target);
    } catch {
      setError("Không thể kết nối máy chủ.");
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitLogin(email, password);
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#D7ECFF] via-[#EEF6FF] to-[#FFF4D9] flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Ánh nắng & mây pastel trang trí nền kiểu Ảnh 1 */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-24 w-96 h-96 rounded-full bg-sky-300/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-24 -right-24 w-96 h-96 rounded-full bg-amber-300/35 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-4xl grid md:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Cột trái: Form lên tàu Sunny Clay 3D */}
        <div className="md:col-span-6 clay-card rounded-[32px] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl clay-kpi-sun flex items-center justify-center shrink-0 animate-float-slow">
                  <StrawHatLogo className="w-10 h-10" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-black text-slate-900 leading-tight">
                    Băng Mũ Rơm • Meta Ecom
                  </h1>
                  <p className="text-xs text-blue-700 font-bold">
                    Hải trình quản lý công việc nội bộ vui vẻ!
                  </p>
                </div>
              </div>
              <SunnyShipIllustration className="w-12 h-12 shrink-0 hidden sm:block animate-pirate-bob" />
            </div>

            <div className="rounded-[24px] overflow-hidden border-2 border-white shadow-[0_12px_24px_-10px_rgba(37,99,235,0.25)] mb-5">
              <Pirate3DSoloStage
                name={previewAccount.name}
                scope={previewAccount.scope}
                celebrateNonce={previewNonce}
                caption={`Nhân vật 3D: ${previewAccount.name}`}
                className="h-48 w-full"
              />
            </div>

            <h2 className="font-display text-xl font-black text-slate-900 mb-1">
              Lên tàu ra khơi thôi! ⚓
            </h2>
            <p className="text-xs text-slate-500 mb-4 font-medium">
              Đăng nhập bằng tài khoản thuyền viên để xem hải đồ dự án của bạn.
            </p>

            {error && (
              <div className="mb-3 rounded-2xl clay-kpi-peach px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                  Tài khoản / Email đăng nhập
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-blue-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ten@metaecom.vn hoặc tên đăng nhập"
                    className="w-full rounded-2xl border border-blue-200/80 bg-[#FAFBFD] pl-10 pr-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 shadow-[inset_0_2px_4px_rgba(15,23,42,0.04)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-blue-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-2xl border border-blue-200/80 bg-[#FAFBFD] pl-10 pr-3.5 py-2.5 text-sm focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 shadow-[inset_0_2px_4px_rgba(15,23,42,0.04)]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl clay-btn-primary disabled:opacity-60 font-extrabold py-3 px-4 text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? "Đang nhổ neo..." : "Lên tàu Sunny!"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="mt-5 pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] text-slate-500 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Hải đồ từng dự án được bảo vệ &amp; phân quyền riêng biệt.</span>
          </div>
        </div>

        {/* Cột phải: Chọn nhanh thành viên băng Mũ Rơm — Floating Ocean Clay Panel */}
        {showDemoAccounts && (
          <div className="md:col-span-6 clay-sidebar rounded-[32px] p-6 text-white flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 border border-white/30 px-3 py-1 text-xs font-extrabold text-white">
                  <Anchor className="w-3.5 h-3.5 text-amber-200" />
                  Chọn nhanh Thuyền viên (Pass: 123456)
                </div>
                <LogPose3DIcon className="w-8 h-8 shrink-0" />
              </div>
              <h3 className="font-display text-lg font-black text-white mb-1">
                Trải nghiệm góc nhìn từng thành viên
              </h3>
              <p className="text-xs text-blue-100/90 mb-4 leading-relaxed">
                <strong>Thuyền trưởng</strong> nhìn thấy toàn bộ hạm đội; các <strong>Hoa tiêu</strong> chỉ xem hải đồ dự án mình phụ trách &amp; thanh năng lượng đồng đội.
              </p>

              <div className="space-y-2.5">
                {DEMO_ACCOUNTS.slice(0, 1).map((acc) => {
                  const isPreview = previewAccount.email === acc.email;
                  return (
                    <button
                      key={acc.email}
                      type="button"
                      disabled={loading}
                      onMouseEnter={() => {
                        setPreviewAccount(acc);
                        setPreviewNonce((n) => n + 1);
                      }}
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword("123456");
                        submitLogin(acc.email, "123456");
                      }}
                      className={`w-full text-left rounded-2xl px-3.5 py-2.5 transition-all duration-150 hover:-translate-y-0.5 flex items-center justify-between gap-2.5 cursor-pointer ${
                        isPreview
                          ? "clay-nav-active"
                          : "bg-white/15 hover:bg-white/25 border border-white/25 text-white"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-black truncate ${
                            isPreview ? "text-blue-950" : "text-white"
                          }`}
                        >
                          {acc.name}
                        </div>
                        <div
                          className={`text-[11px] font-semibold truncate ${
                            isPreview ? "text-blue-600" : "text-blue-100/85"
                          }`}
                        >
                          {acc.tag} • {acc.email}
                        </div>
                      </div>
                      <PirateAvatar
                        name={acc.name}
                        color={acc.hex}
                        scope={acc.scope}
                        size="md"
                      />
                    </button>
                  );
                })}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.slice(1).map((acc) => {
                    const isPreview = previewAccount.email === acc.email;
                    return (
                      <button
                        key={acc.email}
                        type="button"
                        disabled={loading}
                        onMouseEnter={() => {
                          setPreviewAccount(acc);
                          setPreviewNonce((n) => n + 1);
                        }}
                        onClick={() => {
                          setEmail(acc.email);
                          setPassword("123456");
                          submitLogin(acc.email, "123456");
                        }}
                        className={`w-full text-left rounded-2xl p-2.5 transition-all duration-150 hover:-translate-y-0.5 flex items-center justify-between gap-2.5 cursor-pointer ${
                          isPreview
                            ? "clay-nav-active"
                            : "bg-white/15 hover:bg-white/25 border border-white/20 text-white"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-extrabold truncate ${
                              isPreview ? "text-blue-950" : "text-white"
                            }`}
                          >
                            {acc.name}
                          </div>
                          <div
                            className={`text-[10.5px] font-bold truncate ${
                              isPreview ? "text-blue-600" : "text-amber-200"
                            }`}
                          >
                            {acc.tag}
                          </div>
                        </div>
                        <PirateAvatar
                          name={acc.name}
                          color={acc.hex}
                          scope={acc.scope}
                          size="md"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <p className="mt-4 text-[11px] text-blue-100/70">
              Khi chạy chính thức chỉ cần thêm{" "}
              <code className="rounded bg-white/15 px-1.5 py-0.5 text-amber-200">
                NEXT_PUBLIC_HIDE_DEMO_USERS=true
              </code>{" "}
              để ẩn danh sách demo này.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
