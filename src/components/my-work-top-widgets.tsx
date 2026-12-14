"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, GraduationCap, Plus, Sparkles } from "lucide-react";
import {
  CheckinWidget,
  type TodayPlanCheckinSummary,
} from "@/components/checkin-widget";
import {
  Pirate3DCharacterCutout,
  SunnyShipIllustration,
  TreasureChest3DIcon,
  getPirateCharacter,
} from "@/components/pirate-art";
import { MotivationalQuoteWidget } from "@/components/motivational-quote-widget";
import { BirthdayCelebrationBanner } from "@/components/birthday-banner";

const Pirate3DSoloStage = dynamic(
  () =>
    import("@/components/pirate-3d-stage").then((m) => m.Pirate3DSoloStage),
  { ssr: false }
);
import { getToneCopy } from "@/lib/tone";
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
  const tone = getToneCopy(currentUserTone);
  const [showPirateExtras, setShowPirateExtras] = useState(false);
  const pirateChar = getPirateCharacter(
    currentUserName,
    currentUserScope,
    currentUserPirateCharacter
  );

  return (
    <>
      {/* Hero Banner Nhật Ký Hải Trình — Sunny Clay 3D */}
      <div className="clay-hero rounded-[28px] px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-5 min-w-0">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 flex items-center justify-center rounded-[24px] bg-white/75 border border-white shadow-[0_10px_20px_-8px_rgba(37,99,235,0.22),inset_0_2px_4px_rgba(255,255,255,1)]">
              <Pirate3DCharacterCutout
                name={currentUserName}
                scope={currentUserScope}
                pirateCharacter={currentUserPirateCharacter}
                className="w-[88px] h-[88px] sm:w-[104px] sm:h-[104px] -mt-3 animate-pirate-bob"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/80 border border-white px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700 shadow-2xs">
                <span>{pirateChar.emoji} {pirateChar.rank}</span>
                <span>•</span>
                <span>{todayDate}</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-black text-slate-900 leading-tight">
                {currentUserIcon ? `${currentUserIcon} ` : ""}
                Chào {currentUserName}! ☀️
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                {currentUserMotto || `${tone.greetingPrefix} ${currentUserName}!`}
              </p>
              <div className="pt-1.5 flex flex-wrap items-center gap-2">
                {!hideCreateButton && (
                  <button
                    type="button"
                    onClick={onOpenCreate}
                    className="clay-btn-primary rounded-2xl px-4 py-2 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Tạo Task / Order Media
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowPirateExtras((v) => !v)}
                  className={`rounded-2xl px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 transition hover:-translate-y-0.5 cursor-pointer ${
                    showPirateExtras
                      ? "clay-kpi-sun text-amber-950 ring-2 ring-amber-400"
                      : "clay-pill text-slate-700 hover:bg-amber-50/70"
                  }`}
                  title="Ẩn/hiện Nhân vật 3D & Câu nói động lực"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  {showPirateExtras ? "Thu gọn 3D" : "3D & Động lực"}
                </button>
              </div>
            </div>
          </div>

          <div className="hidden lg:flex items-center justify-center shrink-0 pr-2">
            <SunnyShipIllustration className="w-28 h-28 animate-float-slow" />
          </div>
        </div>
      </div>

      {showPirateExtras && (
        <MotivationalQuoteWidget toneMode={currentUserTone} compact />
      )}

      <BirthdayCelebrationBanner
        todayBirthdays={todayBirthdays}
        currentUserId={currentUserId}
      />

      {/* Check-in 9h sáng gọn full-width; khi bật 3D thì chia 8/4 với Nhân vật 3D */}
      <div
        className={
          showPirateExtras
            ? "grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
            : ""
        }
      >
        <div className={showPirateExtras ? "lg:col-span-8 flex" : "flex"}>
          <CheckinWidget
            todayDate={todayDate}
            initialCheckin={initialCheckin}
            todayPlanSummary={todayPlanSummary}
            onStatusChange={onCheckinStatusChange}
          />
        </div>
        {showPirateExtras && (
          <div className="lg:col-span-4">
            <Pirate3DSoloStage
              name={currentUserName}
              scope={currentUserScope}
              pirateCharacter={currentUserPirateCharacter}
              checkinStatus={liveCheckinStatus}
              celebrateNonce={celebrateNonce}
              caption={`${pirateChar.characterName} • ${currentUserName}`}
              className="h-48 lg:h-full min-h-[185px] w-full"
            />
          </div>
        )}
      </div>

      {/* Widget Khu Luyện Tập: Thẻ tương phản Deep Ocean kiểu Ảnh 2 */}
      {pendingCourses.length > 0 && (
        <div className="clay-hero-deep rounded-[26px] px-4 py-4 sm:px-5 text-white flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <TreasureChest3DIcon className="w-10 h-10" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <GraduationCap className="w-3.5 h-3.5" />
                Hải trình luyện tập đang mở
              </div>
              <div className="font-display text-sm sm:text-base font-black text-white mt-0.5">
                Bạn còn {pendingCourses.length} khóa bắt buộc đang học dở
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {pendingCourses.slice(0, 3).map((c) => (
                  <Link
                    key={c.id}
                    href={`/knowledge?courseId=${c.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1 text-[11px] font-bold text-white transition"
                  >
                    <span className="truncate max-w-[200px]">{c.title}</span>
                    <span className="rounded-full bg-amber-300 text-slate-950 px-1.5 py-0.5 text-[10px] font-black">
                      {c.percent}%
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <Link
            href="/knowledge"
            className="clay-btn-gold rounded-2xl px-4 py-2 text-xs font-black inline-flex items-center gap-1.5 shrink-0"
          >
            Vào Khu Luyện Tập
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </>
  );
}
