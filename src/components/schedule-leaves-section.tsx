"use client";

import { useMemo, useState } from "react";
import {
  BookmarkPlus,
  CalendarCheck2,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type { AuthUser } from "@/lib/auth";
import { LEAVE_STATUS_META, LEAVE_TYPE_META } from "@/lib/constants";
import { formatVnFullDate, shiftVnWeekStart } from "@/lib/dates";
import { isImeComposingKeyEvent } from "@/lib/ime";
import type {
  ScheduleCustomLinkItem,
  ScheduleLeaveLinks,
  ScheduleLinkAccent,
} from "@/lib/schedule-links";
import {
  DEFAULT_WEEKLY_SHIFTS,
  type WeeklyShiftsMap,
  type WorkScheduleEntry,
} from "@/lib/work-schedule";
import { PirateAvatar } from "@/components/pirate-art";
import { ConfirmDeleteModal } from "@/components/confirm-delete-modal";
import {
  ScheduleWorkRegisterForm,
  ScheduleWorkTeamBoard,
} from "@/components/schedule-work-register-card";
import { useToast } from "@/components/toast-provider";
import type { LeaveRequestItem } from "@/types/crm";
import type { LeaveType } from "@/generated/prisma/client";

const LINK_ACCENT_STYLES: Record<
  ScheduleLinkAccent,
  {
    label: string;
    swatch: string;
    card: string;
    iconBox: string;
    openBtn: string;
    saveBtn: string;
    ring: string;
  }
> = {
  amber: {
    label: "Vàng cam",
    swatch: "bg-amber-500",
    card: "border-amber-200/90 bg-gradient-to-br from-amber-50/60 via-white to-white",
    iconBox: "bg-amber-100 text-amber-700 border-amber-200",
    openBtn: "bg-amber-500 hover:bg-amber-600 text-white",
    saveBtn: "bg-amber-600 hover:bg-amber-700 text-white",
    ring: "focus:border-amber-400",
  },
  blue: {
    label: "Xanh dương",
    swatch: "bg-blue-600",
    card: "border-blue-200/90 bg-gradient-to-br from-blue-50/60 via-white to-white",
    iconBox: "bg-blue-100 text-blue-700 border-blue-200",
    openBtn: "bg-blue-600 hover:bg-blue-700 text-white",
    saveBtn: "bg-blue-600 hover:bg-blue-700 text-white",
    ring: "focus:border-blue-400",
  },
  emerald: {
    label: "Xanh lá",
    swatch: "bg-emerald-600",
    card: "border-emerald-200/90 bg-gradient-to-br from-emerald-50/60 via-white to-white",
    iconBox: "bg-emerald-100 text-emerald-700 border-emerald-200",
    openBtn: "bg-emerald-600 hover:bg-emerald-700 text-white",
    saveBtn: "bg-emerald-600 hover:bg-emerald-700 text-white",
    ring: "focus:border-emerald-400",
  },
  violet: {
    label: "Tím",
    swatch: "bg-violet-600",
    card: "border-violet-200/90 bg-gradient-to-br from-violet-50/60 via-white to-white",
    iconBox: "bg-violet-100 text-violet-700 border-violet-200",
    openBtn: "bg-violet-600 hover:bg-violet-700 text-white",
    saveBtn: "bg-violet-600 hover:bg-violet-700 text-white",
    ring: "focus:border-violet-400",
  },
  rose: {
    label: "Hồng",
    swatch: "bg-rose-500",
    card: "border-rose-200/90 bg-gradient-to-br from-rose-50/60 via-white to-white",
    iconBox: "bg-rose-100 text-rose-700 border-rose-200",
    openBtn: "bg-rose-500 hover:bg-rose-600 text-white",
    saveBtn: "bg-rose-600 hover:bg-rose-700 text-white",
    ring: "focus:border-rose-400",
  },
};

const LINK_ACCENT_ORDER: ScheduleLinkAccent[] = [
  "emerald",
  "blue",
  "amber",
  "violet",
  "rose",
];

function formatShortLinkLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const raw = `${host}${path}`;
    return raw.length > 48 ? `${raw.slice(0, 48)}…` : raw;
  } catch {
    return url.length > 48 ? `${url.slice(0, 48)}…` : url;
  }
}

function LeaveQuickLinkCard({
  testId,
  title,
  subtitle,
  placeholder,
  accent,
  icon,
  url,
  note,
  canEdit,
  editableMeta = false,
  onSave,
  onRequestDeleteCard,
}: {
  testId: string;
  title: string;
  subtitle: string;
  placeholder: string;
  accent: ScheduleLinkAccent;
  icon: React.ReactNode;
  url: string;
  note: string;
  canEdit: boolean;
  editableMeta?: boolean;
  onSave: (payload: {
    title: string;
    subtitle: string;
    url: string;
    note: string;
    accent: ScheduleLinkAccent;
  }) => Promise<boolean>;
  onRequestDeleteCard?: () => void;
}) {
  const { showToast } = useToast();
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(title);
  const [subtitleDraft, setSubtitleDraft] = useState(subtitle);
  const [accentDraft, setAccentDraft] = useState<ScheduleLinkAccent>(accent);
  const [urlDraft, setUrlDraft] = useState(url);
  const [noteDraft, setNoteDraft] = useState(note);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const isFormVisible = canEdit && (editing || !url);

  function startEditing() {
    setTitleDraft(title);
    setSubtitleDraft(subtitle);
    setAccentDraft(accent);
    setUrlDraft(url);
    setNoteDraft(note);
    setEditing(true);
  }

  async function handleSave(nextUrlValue: string, nextNoteValue: string) {
    if (editableMeta && !titleDraft.trim()) {
      showToast("Tên khung link không được để trống.", "error");
      return;
    }
    setSaving(true);
    try {
      const ok = await onSave({
        title: editableMeta ? titleDraft.trim() : title,
        subtitle: editableMeta ? subtitleDraft.trim() : subtitle,
        url: nextUrlValue,
        note: nextNoteValue,
        accent: editableMeta ? accentDraft : accent,
      });
      if (ok) {
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast("Đã sao chép đường link.");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("Không sao chép được link.", "error");
    }
  }

  const activeAccent = editing && editableMeta ? accentDraft : accent;
  const accentClasses =
    LINK_ACCENT_STYLES[activeAccent] ?? LINK_ACCENT_STYLES.emerald;

  return (
    <div
      data-testid={testId}
      className={`rounded-2xl border p-4 shadow-2xs space-y-3 ${accentClasses.card}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${accentClasses.iconBox}`}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 leading-snug break-words">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canEdit && (url || editableMeta) && !editing && (
            <button
              type="button"
              data-testid={`${testId}-edit-btn`}
              onClick={startEditing}
              className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
            >
              <Pencil className="w-3 h-3" />
              Sửa
            </button>
          )}
          {canEdit && onRequestDeleteCard && (
            <button
              type="button"
              data-testid={`${testId}-delete-card-btn`}
              onClick={onRequestDeleteCard}
              title="Xóa khung link này"
              className="rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 p-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {isFormVisible ? (
        <div className="space-y-2">
          {editableMeta && editing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                data-testid={`${testId}-title-input`}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                placeholder="Tên khung link *"
                className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none ${accentClasses.ring}`}
              />
              <input
                type="text"
                data-testid={`${testId}-subtitle-input`}
                value={subtitleDraft}
                onChange={(e) => setSubtitleDraft(e.target.value)}
                placeholder="Mô tả ngắn (tùy chọn)"
                className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none ${accentClasses.ring}`}
              />
            </div>
          )}

          <div className="relative">
            <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="url"
              data-testid={`${testId}-url-input`}
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isImeComposingKeyEvent(e)) {
                  e.preventDefault();
                  void handleSave(urlDraft, noteDraft);
                }
              }}
              placeholder={placeholder}
              className={`w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none ${accentClasses.ring}`}
            />
          </div>
          <input
            type="text"
            data-testid={`${testId}-note-input`}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isImeComposingKeyEvent(e)) {
                e.preventDefault();
                void handleSave(urlDraft, noteDraft);
              }
            }}
            placeholder="Ghi chú ngắn (tùy chọn, vd: Cập nhật trước thứ 6 hàng tuần...)"
            className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none ${accentClasses.ring}`}
          />

          {editableMeta && editing && (
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="font-semibold">Màu thẻ:</span>
              <div className="flex items-center gap-1.5">
                {LINK_ACCENT_ORDER.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAccentDraft(a)}
                    title={LINK_ACCENT_STYLES[a].label}
                    className={`w-4 h-4 rounded-full cursor-pointer transition ${LINK_ACCENT_STYLES[a].swatch} ${
                      accentDraft === a
                        ? "ring-2 ring-offset-1 ring-slate-700 scale-110"
                        : "opacity-65 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid={`${testId}-save-btn`}
                disabled={
                  saving ||
                  (!editableMeta && !urlDraft.trim() && !url) ||
                  (editableMeta && !titleDraft.trim())
                }
                onClick={() => void handleSave(urlDraft, noteDraft)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50 ${accentClasses.saveBtn}`}
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? "Đang lưu..." : "Lưu link"}
              </button>
              {editing && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setTitleDraft(title);
                    setSubtitleDraft(subtitle);
                    setAccentDraft(accent);
                    setUrlDraft(url);
                    setNoteDraft(note);
                    setEditing(false);
                  }}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
              )}
            </div>

            {editing && url && (
              <button
                type="button"
                data-testid={`${testId}-clear-btn`}
                disabled={saving}
                onClick={() => {
                  setUrlDraft("");
                  setNoteDraft("");
                  void handleSave("", "");
                }}
                className="rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 px-2 py-1 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Gỡ link
              </button>
            )}
          </div>
        </div>
      ) : url ? (
        <div className="space-y-2">
          <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 flex items-center justify-between gap-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title={url}
              className="text-xs font-semibold text-slate-700 hover:text-blue-600 truncate inline-flex items-center gap-1.5 min-w-0"
            >
              <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{formatShortLinkLabel(url)}</span>
            </a>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                title="Sao chép link"
                className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 p-1.5 cursor-pointer transition"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`${testId}-open-link`}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition ${accentClasses.openBtn}`}
              >
                <span>Mở link</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
          {note && (
            <p className="text-[11px] text-slate-600 px-0.5 leading-relaxed">
              {note}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-2.5 text-[11px] text-slate-400 italic">
          Chưa gắn link — Leader sẽ cập nhật tại đây.
        </div>
      )}
    </div>
  );
}

export function ScheduleLeavesSection({
  currentUser,
  todayStr,
  currentWeekStart,
  currentWeekEnd,
  leaves,
  onLeavesChange,
  leaveLinks,
  onLeaveLinksChange,
  initialWorkSchedules,
}: {
  currentUser: AuthUser;
  todayStr: string;
  currentWeekStart: string;
  currentWeekEnd: string;
  leaves: LeaveRequestItem[];
  onLeavesChange: React.Dispatch<React.SetStateAction<LeaveRequestItem[]>>;
  leaveLinks: ScheduleLeaveLinks;
  onLeaveLinksChange: React.Dispatch<React.SetStateAction<ScheduleLeaveLinks>>;
  initialWorkSchedules: WorkScheduleEntry[];
}) {
  const { showToast } = useToast();
  const [leaveType, setLeaveType] = useState<LeaveType>("FULL_DAY");
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [leaveReason, setLeaveReason] = useState("");
  const [savingLeave, setSavingLeave] = useState(false);
  const [deleteLeaveTarget, setDeleteLeaveTarget] =
    useState<LeaveRequestItem | null>(null);
  const [addLinkOpen, setAddLinkOpen] = useState(false);
  const [newLinkTitle, setNewLinkTitle] = useState("");
  const [newLinkSubtitle, setNewLinkSubtitle] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [newLinkNote, setNewLinkNote] = useState("");
  const [newLinkAccent, setNewLinkAccent] =
    useState<ScheduleLinkAccent>("emerald");
  const [savingNewLink, setSavingNewLink] = useState(false);
  const [deleteCustomLinkTarget, setDeleteCustomLinkTarget] =
    useState<ScheduleCustomLinkItem | null>(null);
  const [deletingCustomLink, setDeletingCustomLink] = useState(false);

  const nextWeekStart = useMemo(
    () => shiftVnWeekStart(currentWeekStart, 1),
    [currentWeekStart]
  );
  const [selectedWorkWeek, setSelectedWorkWeek] = useState(currentWeekStart);
  const [workSchedulesByWeek, setWorkSchedulesByWeek] = useState<
    Record<string, WorkScheduleEntry[]>
  >(() => ({ [currentWeekStart]: initialWorkSchedules }));
  const [loadingWorkWeek, setLoadingWorkWeek] = useState(false);

  const initialMySchedule = initialWorkSchedules.find(
    (s) => s.userId === currentUser.id
  );
  const [workShifts, setWorkShifts] = useState<WeeklyShiftsMap>(() =>
    initialMySchedule
      ? { ...initialMySchedule.shifts }
      : { ...DEFAULT_WEEKLY_SHIFTS }
  );
  const [workNote, setWorkNote] = useState(() => initialMySchedule?.note ?? "");
  const [savingWorkSchedule, setSavingWorkSchedule] = useState(false);
  const [deleteWorkTarget, setDeleteWorkTarget] =
    useState<WorkScheduleEntry | null>(null);
  const [deletingWorkSchedule, setDeletingWorkSchedule] = useState(false);

  const activeWeekWorkSchedules = useMemo(
    () => workSchedulesByWeek[selectedWorkWeek] ?? [],
    [workSchedulesByWeek, selectedWorkWeek]
  );
  const myActiveWeekSchedule = useMemo(
    () => activeWeekWorkSchedules.find((s) => s.userId === currentUser.id) ?? null,
    [activeWeekWorkSchedules, currentUser.id]
  );

  // Chỉ hiển thị các đơn nghỉ giao với tuần hiện tại (T2 -> CN của tuần này)
  const currentWeekLeaves = useMemo(
    () =>
      leaves.filter(
        (l) => l.startDate <= currentWeekEnd && l.endDate >= currentWeekStart
      ),
    [leaves, currentWeekStart, currentWeekEnd]
  );

  const currentWeekLabel = useMemo(() => {
    const startShort = `${currentWeekStart.slice(8, 10)}/${currentWeekStart.slice(5, 7)}`;
    const endFull = formatVnFullDate(`${currentWeekEnd}T12:00:00+07:00`);
    return `${startShort} → ${endFull}`;
  }, [currentWeekStart, currentWeekEnd]);

  async function handleSelectWorkWeek(targetWeekStart: string) {
    setSelectedWorkWeek(targetWeekStart);
    const cached = workSchedulesByWeek[targetWeekStart];
    if (cached) {
      const mine = cached.find((s) => s.userId === currentUser.id);
      setWorkShifts(mine ? { ...mine.shifts } : { ...DEFAULT_WEEKLY_SHIFTS });
      setWorkNote(mine?.note ?? "");
      return;
    }

    setLoadingWorkWeek(true);
    try {
      const res = await fetch(
        `/api/work-schedules?weekStart=${encodeURIComponent(targetWeekStart)}`
      );
      if (res.ok) {
        const data = await res.json();
        const list: WorkScheduleEntry[] = Array.isArray(data.schedules)
          ? data.schedules
          : [];
        setWorkSchedulesByWeek((prev) => ({
          ...prev,
          [targetWeekStart]: list,
        }));
        const mine = list.find((s) => s.userId === currentUser.id);
        setWorkShifts(mine ? { ...mine.shifts } : { ...DEFAULT_WEEKLY_SHIFTS });
        setWorkNote(mine?.note ?? "");
      }
    } finally {
      setLoadingWorkWeek(false);
    }
  }

  async function handleSubmitWorkSchedule(e: React.FormEvent) {
    e.preventDefault();
    setSavingWorkSchedule(true);
    try {
      const res = await fetch("/api/work-schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart: selectedWorkWeek,
          shifts: workShifts,
          note: workNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không lưu được lịch làm việc.", "error");
        return;
      }
      const saved: WorkScheduleEntry = data.schedule;
      setWorkSchedulesByWeek((prev) => {
        const existing = prev[selectedWorkWeek] ?? [];
        const filtered = existing.filter((s) => s.userId !== saved.userId);
        const next = [...filtered, saved].sort((a, b) =>
          a.user.name.localeCompare(b.user.name, "vi")
        );
        return { ...prev, [selectedWorkWeek]: next };
      });
      showToast("Đã lưu đăng ký lịch làm việc tuần!");
    } catch {
      showToast("Lỗi kết nối khi lưu lịch làm việc.", "error");
    } finally {
      setSavingWorkSchedule(false);
    }
  }

  async function confirmDeleteWorkSchedule() {
    if (!deleteWorkTarget) return;
    setDeletingWorkSchedule(true);
    try {
      const res = await fetch(
        `/api/work-schedules?weekStart=${encodeURIComponent(deleteWorkTarget.weekStart)}&userId=${encodeURIComponent(deleteWorkTarget.userId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setWorkSchedulesByWeek((prev) => ({
          ...prev,
          [deleteWorkTarget.weekStart]: (
            prev[deleteWorkTarget.weekStart] ?? []
          ).filter((s) => s.userId !== deleteWorkTarget.userId),
        }));
        if (deleteWorkTarget.userId === currentUser.id) {
          setWorkShifts({ ...DEFAULT_WEEKLY_SHIFTS });
          setWorkNote("");
        }
        setDeleteWorkTarget(null);
        showToast("Đã xóa đăng ký lịch làm việc.");
      }
    } finally {
      setDeletingWorkSchedule(false);
    }
  }

  async function handleSubmitLeave(e: React.FormEvent) {
    e.preventDefault();
    setSavingLeave(true);
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaveType,
          startDate,
          endDate,
          reason: leaveReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không gửi được đơn nghỉ.", "error");
        return;
      }
      onLeavesChange((prev) => [data.leave, ...prev]);
      setLeaveReason("");
      showToast(
        data.leave.status === "APPROVED"
          ? "Đã lưu lịch nghỉ."
          : "Đã gửi lịch nghỉ chờ Leader duyệt!"
      );
    } finally {
      setSavingLeave(false);
    }
  }

  async function reviewLeave(id: string, status: "APPROVED" | "REJECTED") {
    const res = await fetch("/api/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    const data = await res.json();
    if (res.ok) {
      onLeavesChange((prev) => prev.map((l) => (l.id === id ? data.leave : l)));
      showToast(status === "APPROVED" ? "Đã duyệt lịch nghỉ." : "Đã từ chối.");
    }
  }

  async function confirmDeleteLeave() {
    if (!deleteLeaveTarget) return;
    setSavingLeave(true);
    try {
      const res = await fetch(`/api/leaves?id=${deleteLeaveTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onLeavesChange((prev) =>
          prev.filter((l) => l.id !== deleteLeaveTarget.id)
        );
        setDeleteLeaveTarget(null);
        showToast("Đã hủy lịch nghỉ.");
      }
    } finally {
      setSavingLeave(false);
    }
  }

  async function patchLeaveLinks(
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<boolean> {
    try {
      const res = await fetch("/api/leaves/links", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu khung link.", "error");
        return false;
      }
      onLeaveLinksChange(data.links);
      showToast(successMsg);
      return true;
    } catch {
      showToast("Lỗi kết nối khi lưu khung link.", "error");
      return false;
    }
  }

  async function handleCreateCustomLink(e: React.FormEvent) {
    e.preventDefault();
    if (!newLinkTitle.trim()) {
      showToast("Vui lòng nhập tên cho khung link mới.", "error");
      return;
    }
    setSavingNewLink(true);
    try {
      const ok = await patchLeaveLinks(
        {
          addCustomLink: {
            title: newLinkTitle.trim(),
            subtitle: newLinkSubtitle.trim(),
            url: newLinkUrl.trim(),
            note: newLinkNote.trim(),
            accent: newLinkAccent,
          },
        },
        `Đã thêm khung "${newLinkTitle.trim()}".`
      );
      if (ok) {
        setNewLinkTitle("");
        setNewLinkSubtitle("");
        setNewLinkUrl("");
        setNewLinkNote("");
        setNewLinkAccent("emerald");
        setAddLinkOpen(false);
      }
    } finally {
      setSavingNewLink(false);
    }
  }

  async function confirmDeleteCustomLink() {
    if (!deleteCustomLinkTarget) return;
    setDeletingCustomLink(true);
    try {
      const ok = await patchLeaveLinks(
        { deleteCustomLinkId: deleteCustomLinkTarget.id },
        `Đã xóa khung "${deleteCustomLinkTarget.title}".`
      );
      if (ok) {
        setDeleteCustomLinkTarget(null);
      }
    } finally {
      setDeletingCustomLink(false);
    }
  }

  const customLinks = leaveLinks.customLinks ?? [];
  const isLeader = currentUser.role === "LEADER";

  return (
    <div className="space-y-5">
      {/* Khu vực các khung chèn & mở nhanh Link Nghỉ Bù, Đăng Ký Lịch Làm Việc + Thêm mới */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              🔗 Khung Link Lịch Nghỉ &amp; Làm Việc ({2 + customLinks.length})
            </span>
          </div>

          {isLeader && (
            <button
              type="button"
              data-testid="leave-links-add-btn"
              onClick={() => setAddLinkOpen((v) => !v)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                addLinkOpen
                  ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  : "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs"
              }`}
            >
              {addLinkOpen ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  Đóng biểu mẫu
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  Thêm khung link mới
                </>
              )}
            </button>
          )}
        </div>

        {isLeader && addLinkOpen && (
          <form
            data-testid="leave-links-add-form"
            onSubmit={handleCreateCustomLink}
            className="rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <BookmarkPlus className="w-4 h-4 text-emerald-700 shrink-0" />
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Thêm khung link mới cho team
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tên khung *
                </label>
                <input
                  type="text"
                  required
                  data-testid="leave-links-new-title"
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder="VD: Link Đăng Ký OT, Link Quy Định Nghỉ Phép..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Mô tả ngắn (tùy chọn)
                </label>
                <input
                  type="text"
                  data-testid="leave-links-new-subtitle"
                  value={newLinkSubtitle}
                  onChange={(e) => setNewLinkSubtitle(e.target.value)}
                  placeholder="VD: Bảng tổng hợp giờ tăng ca & chấm công tháng"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Đường link (có thể dán luôn hoặc dán sau)
                </label>
                <div className="relative">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="url"
                    data-testid="leave-links-new-url"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://docs.google.com/... hoặc https://forms.gle/..."
                    className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Ghi chú thêm (tùy chọn)
                </label>
                <input
                  type="text"
                  data-testid="leave-links-new-note"
                  value={newLinkNote}
                  onChange={(e) => setNewLinkNote(e.target.value)}
                  placeholder="VD: Gửi trước 17h thứ 6 hàng tuần..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-bold">Màu thẻ:</span>
                <div className="flex items-center gap-1.5">
                  {LINK_ACCENT_ORDER.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setNewLinkAccent(a)}
                      title={LINK_ACCENT_STYLES[a].label}
                      className={`w-5 h-5 rounded-full cursor-pointer transition ${LINK_ACCENT_STYLES[a].swatch} ${
                        newLinkAccent === a
                          ? "ring-2 ring-offset-2 ring-slate-800 scale-110"
                          : "opacity-65 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingNewLink}
                  onClick={() => setAddLinkOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  data-testid="leave-links-new-submit"
                  disabled={savingNewLink || !newLinkTitle.trim()}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {savingNewLink ? "Đang tạo..." : "Tạo khung link"}
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <LeaveQuickLinkCard
            testId="leave-link-card-comp-off"
            title="Link Nghỉ Bù Team"
            subtitle="Bảng theo dõi & đối soát ngày nghỉ bù của cả team"
            placeholder="Dán link Google Sheet / Docs nghỉ bù team..."
            accent="amber"
            icon={<CalendarClock className="w-4 h-4" />}
            url={leaveLinks.compOffUrl}
            note={leaveLinks.compOffNote}
            canEdit={isLeader}
            onSave={({ url: nextUrl, note: nextNote }) =>
              patchLeaveLinks(
                { compOffUrl: nextUrl, compOffNote: nextNote },
                nextUrl.trim()
                  ? "Đã lưu link nghỉ bù team."
                  : "Đã gỡ link nghỉ bù team."
              )
            }
          />

          <LeaveQuickLinkCard
            testId="leave-link-card-work-schedule"
            title="Link Đăng Ký Lịch Làm Việc"
            subtitle="Form / Sheet đăng ký ca làm việc, lịch trực & WFH"
            placeholder="Dán link Google Form / Sheet đăng ký lịch làm việc..."
            accent="blue"
            icon={<CalendarCheck2 className="w-4 h-4" />}
            url={leaveLinks.workScheduleUrl}
            note={leaveLinks.workScheduleNote}
            canEdit={isLeader}
            onSave={({ url: nextUrl, note: nextNote }) =>
              patchLeaveLinks(
                { workScheduleUrl: nextUrl, workScheduleNote: nextNote },
                nextUrl.trim()
                  ? "Đã lưu link đăng ký lịch làm việc."
                  : "Đã gỡ link đăng ký lịch làm việc."
              )
            }
          />

          {customLinks.map((item) => (
            <LeaveQuickLinkCard
              key={item.id}
              testId={`leave-link-card-custom-${item.id}`}
              title={item.title}
              subtitle={item.subtitle || "Liên kết dùng chung của team"}
              placeholder="Dán đường link Google Sheet / Form / Docs..."
              accent={item.accent}
              icon={<Link2 className="w-4 h-4" />}
              url={item.url}
              note={item.note}
              canEdit={isLeader}
              editableMeta
              onSave={({
                title: nextTitle,
                subtitle: nextSubtitle,
                url: nextUrl,
                note: nextNote,
                accent: nextAccent,
              }) =>
                patchLeaveLinks(
                  {
                    updateCustomLink: {
                      id: item.id,
                      title: nextTitle,
                      subtitle: nextSubtitle,
                      url: nextUrl,
                      note: nextNote,
                      accent: nextAccent,
                    },
                  },
                  `Đã cập nhật khung "${nextTitle}".`
                )
              }
              onRequestDeleteCard={() => setDeleteCustomLinkTarget(item)}
            />
          ))}
        </div>
      </div>

      {/* Hàng 2 form song song: Đăng Ký Lịch Nghỉ (trái) + Đăng Ký Lịch Làm Việc (phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <form
          data-testid="leave-register-form"
          onSubmit={handleSubmitLeave}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-slate-900">
            🏖️ Đăng Ký Lịch Nghỉ / WFH / Công Tác
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Hình thức
            </label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as LeaveType)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              {Object.entries(LEAVE_TYPE_META).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Từ ngày *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Đến ngày *
              </label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Lý do / Người bàn giao tạm thời
            </label>
            <textarea
              rows={3}
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="VD: Xin nghỉ buổi sáng thi trên trường, các bài ngày mai đã hẹn giờ đăng sẵn..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={savingLeave}
            className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 text-xs font-bold cursor-pointer"
          >
            {savingLeave ? "Đang gửi..." : "Gửi Đăng Ký Lịch Nghỉ"}
          </button>
        </form>

        <ScheduleWorkRegisterForm
          currentWeekStart={currentWeekStart}
          nextWeekStart={nextWeekStart}
          selectedWeekStart={selectedWorkWeek}
          onSelectWeekStart={(w) => void handleSelectWorkWeek(w)}
          shifts={workShifts}
          onShiftsChange={setWorkShifts}
          note={workNote}
          onNoteChange={setWorkNote}
          hasExistingForMe={Boolean(myActiveWeekSchedule)}
          saving={savingWorkSchedule}
          loadingWeek={loadingWorkWeek}
          onSubmit={handleSubmitWorkSchedule}
        />
      </div>

      {/* Lịch Nghỉ Toàn Team nằm ngay bên dưới — chỉ hiển thị trong tuần hiện tại */}
      <div
        data-testid="team-leaves-current-week"
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900">
              📅 Lịch Nghỉ Toàn Team ({currentWeekLeaves.length})
            </h2>
            <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-0.5 text-[11px] font-bold">
              Tuần hiện tại • {currentWeekLabel}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Chỉ hiển thị các đơn nghỉ trong tuần hiện tại
          </span>
        </div>

        {currentWeekLeaves.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-6 text-center">
            Tuần này ({currentWeekLabel}) chưa có ai đăng ký lịch nghỉ / WFH.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {currentWeekLeaves.map((l) => {
              const typeMeta =
                LEAVE_TYPE_META[l.leaveType] || LEAVE_TYPE_META.FULL_DAY;
              const statusMeta =
                LEAVE_STATUS_META[l.status] || LEAVE_STATUS_META.PENDING;
              return (
                <div
                  key={l.id}
                  data-testid={`leave-item-${l.id}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <PirateAvatar
                      name={l.user.name}
                      color={l.user.avatarColor}
                      scope={l.user.departmentScope}
                      pirateCharacter={l.user.pirateCharacter}
                      size="md"
                    />
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-slate-900">
                          {l.user.name}
                        </strong>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.colorClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-700">
                        📆 {formatVnFullDate(`${l.startDate}T12:00:00+07:00`)}
                        {l.endDate !== l.startDate
                          ? ` → ${formatVnFullDate(`${l.endDate}T12:00:00+07:00`)}`
                          : ""}
                      </div>
                      {l.reason && <p className="text-slate-600">{l.reason}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {currentUser.role === "LEADER" &&
                      l.status === "PENDING" && (
                        <>
                          <button
                            type="button"
                            onClick={() => reviewLeave(l.id, "APPROVED")}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={() => reviewLeave(l.id, "REJECTED")}
                            className="rounded-lg border border-rose-200 bg-white text-rose-600 px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Từ chối
                          </button>
                        </>
                      )}
                    {(currentUser.role === "LEADER" ||
                      l.userId === currentUser.id) && (
                      <button
                        type="button"
                        onClick={() => setDeleteLeaveTarget(l)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Xóa lịch nghỉ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bảng tổng hợp Lịch Làm Việc Toàn Team theo tuần */}
      <ScheduleWorkTeamBoard
        currentUser={currentUser}
        selectedWeekStart={selectedWorkWeek}
        currentWeekStart={currentWeekStart}
        schedules={activeWeekWorkSchedules}
        loading={loadingWorkWeek}
        onDeleteEntry={(entry) => setDeleteWorkTarget(entry)}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteLeaveTarget)}
        itemName={
          deleteLeaveTarget
            ? `Lịch nghỉ ${deleteLeaveTarget.startDate} của ${deleteLeaveTarget.user.name}`
            : ""
        }
        toneMode={currentUser.preferredTone}
        permanentWarning
        loading={savingLeave}
        onConfirm={confirmDeleteLeave}
        onCancel={() => setDeleteLeaveTarget(null)}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteCustomLinkTarget)}
        itemName={
          deleteCustomLinkTarget
            ? `Khung link "${deleteCustomLinkTarget.title}"`
            : ""
        }
        toneMode={currentUser.preferredTone}
        permanentWarning
        loading={deletingCustomLink}
        onConfirm={confirmDeleteCustomLink}
        onCancel={() => setDeleteCustomLinkTarget(null)}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteWorkTarget)}
        itemName={
          deleteWorkTarget
            ? `Lịch làm việc tuần ${deleteWorkTarget.weekStart} của ${deleteWorkTarget.user.name}`
            : ""
        }
        toneMode={currentUser.preferredTone}
        permanentWarning
        loading={deletingWorkSchedule}
        onConfirm={confirmDeleteWorkSchedule}
        onCancel={() => setDeleteWorkTarget(null)}
      />
    </div>
  );
}
