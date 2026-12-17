"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, GraduationCap, Plus, Sparkles } from "lucide-react";
import {
  CheckinWidget,
  type TodayPlanCheckinSummary,
} from "@/components/checkin-widget";
import { getPirateCharacter } from "@/components/pirate-art";
import { MotivationalQuoteWidget } from "@/components/motivational-quote-widget";
import { BirthdayCelebrationBanner } from "@/components/birthday-banner";

const Pirate3DSoloStage = dynamic(
  () =>
    import("@/components/pirate-3d-stage").then((m) => m.Pirate3DSoloStage),
  { ssr: false }
);
import type { PendingMandatoryCourseSummary } from "@/lib/knowledge-data";
import type {
  BirthdayMemberInfo,
  CheckinItem,
  SimpleProject,
} from "@/types/crm";

interface MyWorkTopWidgetsProps {
  currentUserId: string;
  currentUserName: string;
  currentUserAvatarColor: string;
  currentUserScope: string;
  currentUserPirateCharacter?: string | null;
  currentUserTone: string;
  currentUserIcon?: string | null;
  currentUserMotto?: string | null;
  todayDate: string;
  initialCheckin: CheckinItem | null;
  todayPlanSummary?: TodayPlanCheckinSummary;
  liveCheckinStatus: "ON_TRACK" | "AT_RISK" | "DONE_TODAY" | "NONE";
  celebrateNonce: number;
  projects: SimpleProject[];
  todayBirthdays: BirthdayMemberInfo[];
  pendingCourses: PendingMandatoryCourseSummary[];
  hideCreateButton?: boolean;
  onOpenCreate: () => void;
  onCheckinStatusChange: (
    status: "ON_TRACK" | "AT_RISK" | "DONE_TODAY" | "NONE"
  ) => void;
}

export function MyWorkTopWidgets({
  currentUserId,
  currentUserName,
  currentUserScope,
  currentUserPirateCharacter,
  currentUserTone,
  currentUserIcon,
  currentUserMotto,
  todayDate,
  initialCheckin,
  todayPlanSummary,
  liveCheckinStatus,
  celebrateNonce,
  projects,
  todayBirthdays,
  pendingCourses,
  hideCreateButton = false,
  onOpenCreate,
  onCheckinStatusChange,
}: MyWorkTopWidgetsProps) {
  const [showPirateExtras, setShowPirateExtras] = useState(false);
  const pirateChar = getPirateCharacter(
    currentUserName,
    currentUserScope,
    currentUserPirateCharacter
  );
  const planPercent =
    todayPlanSummary && todayPlanSummary.total > 0
      ? Math.round((todayPlanSummary.done / todayPlanSummary.total) * 100)
      : 0;
  const trimmedMotto = currentUserMotto?.trim() || "";

  return (
    <>
      {/* Thanh lệnh tinh gọn 1 hàng: Chào + Điểm danh 1 chạm + Tạo Task + Bật/tắt 3D */}
      <div className="clay-hero rounded-[20px] px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="order-1 flex items-center gap-2 min-w-0">
          <span className="text-base leading-none shrink-0" aria-hidden="true">
            {currentUserIcon || pirateChar.emoji}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="font-display text-sm sm:text-[15px] font-black text-slate-900 leading-tight truncate">
                Chào {currentUserName}
              </h1>
              <span className="rounded-full bg-white/85 border border-white px-2 py-0.5 text-[10.5px] font-extrabold text-blue-700 leading-none">
                {todayDate}
              </span>
              {todayPlanSummary && todayPlanSummary.total > 0 && (
                <span className="rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-800 leading-none tabular-nums">
                  {todayPlanSummary.done}/{todayPlanSummary.total} xong ({planPercent}%)
                </span>
              )}
            </div>
            {trimmedMotto && (
              <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                {trimmedMotto}
              </p>
            )}
          </div>
        </div>

        <CheckinWidget
          todayDate={todayDate}
          initialCheckin={initialCheckin}
          todayPlanSummary={todayPlanSummary}
          variant="inline"
          onStatusChange={onCheckinStatusChange}
        />

        <div className="order-3 flex items-center gap-1.5 shrink-0">
          {!hideCreateButton && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="clay-btn-primary rounded-xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tạo Task / Order
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPirateExtras((v) => !v)}
            className={`rounded-xl px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer ${
              showPirateExtras
                ? "clay-kpi-sun text-amber-950 ring-2 ring-amber-400"
                : "clay-pill text-slate-600 hover:bg-amber-50/70"
            }`}
            title="Ẩn/hiện Nhân vật 3D & Câu nói động lực"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>{showPirateExtras ? "Ẩn 3D" : "3D"}</span>
          </button>
        </div>
      </div>

      {showPirateExtras && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          <div className="lg:col-span-8 flex flex-col justify-center">
            <MotivationalQuoteWidget toneMode={currentUserTone} compact />
          </div>
          <div className="lg:col-span-4">
            <Pirate3DSoloStage
              name={currentUserName}
              scope={currentUserScope}
              pirateCharacter={currentUserPirateCharacter}
              checkinStatus={liveCheckinStatus}
              celebrateNonce={celebrateNonce}
              caption={`${pirateChar.characterName} • ${currentUserName}`}
              className="h-44 lg:h-full min-h-[168px] w-full"
            />
          </div>
        </div>
      )}

      <BirthdayCelebrationBanner
        todayBirthdays={todayBirthdays}
        currentUserId={currentUserId}
      />

      {/* Khóa học bắt buộc — thanh mảnh 1 hàng */}
      {pendingCourses.length > 0 && (
        <div className="clay-hero-deep rounded-[18px] px-3.5 py-2 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300 shrink-0">
              <GraduationCap className="w-4 h-4" />
              Còn {pendingCourses.length} khóa bắt buộc:
            </span>
            {pendingCourses.slice(0, 3).map((c) => (
              <Link
                key={c.id}
                href={`/knowledge?courseId=${c.id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white transition"
              >
                <span className="truncate max-w-[180px]">{c.title}</span>
                <span className="rounded-full bg-amber-300 text-slate-950 px-1.5 py-0.2 text-[10px] font-black">
                  {c.percent}%
                </span>
              </Link>
            ))}
          </div>

          <Link
            href="/knowledge"
            className="clay-btn-gold rounded-xl px-3 py-1 text-[11.5px] font-black inline-flex items-center gap-1 shrink-0"
          >
            Học ngay
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </>
  );
}
