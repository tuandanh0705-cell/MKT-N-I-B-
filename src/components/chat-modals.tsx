"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  Film,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import { PirateAvatar } from "@/components/pirate-art";
import { useToast } from "@/components/toast-provider";
import { formatMediaFileSize } from "@/lib/chat-media";
import type { ChatParticipantUser, ChatRoomSummary } from "@/types/crm";
import type { UserRole } from "@/generated/prisma/client";

const ANON_MODAL_ALIASES = [
  "🎭 Hải Tặc Bí Ẩn",
  "🦉 Cú Đêm Trên Buồm",
  "👒 Bóng Ma Tàu Sunny",
  "🌊 Thủy Thủ Vô Danh",
  "🪙 Kho Báu Bí Mật",
  "🔥 Kẻ Giấu Mặt",
];

export function ChatAnonymousDirectModal({
  open,
  teammates,
  onClose,
  onOpened,
}: {
  open: boolean;
  teammates: ChatParticipantUser[];
  onClose: () => void;
  onOpened: (room: ChatRoomSummary, alias: string) => void;
}) {
  const { showToast } = useToast();
  const [targetUserId, setTargetUserId] = useState("");
  const [alias, setAlias] = useState(ANON_MODAL_ALIASES[0]);
  const [opening, setOpening] = useState(false);

  if (!open) return null;

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!targetUserId) {
      showToast("Vui lòng chọn người bạn muốn nhắn ẩn danh.", "info");
      return;
    }
    setOpening(true);
    try {
      const res = await fetch("/api/chat/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "DIRECT",
          targetUserId,
          isAnonymousThread: true,
          anonymousAlias: alias,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không mở được hội thoại ẩn danh.", "error");
        return;
      }
      const room: ChatRoomSummary = data.room;
      setTargetUserId("");
      onOpened(room, alias);
    } catch {
      showToast("Lỗi kết nối khi mở hội thoại ẩn danh.", "error");
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />
      <form
        onSubmit={handleStart}
        className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-2xl border-2 border-indigo-300 shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-indigo-950 text-amber-300 flex items-center justify-center shrink-0">
              <EyeOff className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                🕵️ Nhắn Tin Ẩn Danh 1-1
              </h3>
              <p className="text-[11px] text-slate-500">
                Tạo hội thoại tách biệt hoàn toàn — không dính vào đoạn chat tên thật
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-indigo-950 text-indigo-100 px-3 py-2.5 text-xs flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>
            Người nhận sẽ thấy một cuộc hội thoại riêng mang tên{" "}
            <strong className="text-amber-300">{alias}</strong> (không thấy tên thật, không thấy avatar của bạn) và vẫn có thể trả lời lại bình thường.
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            Chọn biệt danh hiển thị
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {ANON_MODAL_ALIASES.map((item) => {
              const active = alias === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setAlias(item)}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-bold text-left transition cursor-pointer ${
                    active
                      ? "bg-indigo-900 text-amber-300 border-indigo-700 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-xs font-bold text-slate-700 mb-2">
            Chọn người nhận tin nhắn ẩn danh *
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
            {teammates.map((m) => {
              const selected = targetUserId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTargetUserId(m.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border-2 px-2.5 py-2 text-left transition cursor-pointer ${
                    selected
                      ? "border-indigo-500 bg-indigo-50"
                      : "border-slate-200 bg-white hover:border-indigo-300"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PirateAvatar
                      name={m.name}
                      color={m.avatarColor}
                      scope={m.departmentScope}
                      pirateCharacter={m.pirateCharacter}
                      size="sm"
                      animate={false}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {m.name}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {m.title}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={opening || !targetUserId}
            className="rounded-xl bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-amber-300 px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
            {opening ? "Đang mở..." : "Mở hội thoại ẩn danh"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ChatCreateGroupModal({
  open,
  teammates,
  onClose,
  onCreated,
}: {
  open: boolean;
  teammates: ChatParticipantUser[];
  onClose: () => void;
  onCreated: (room: ChatRoomSummary) => void;
}) {
  const { showToast } = useToast();
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [groupAllowAnon, setGroupAllowAnon] = useState(true);
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  if (!open) return null;

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (groupMemberIds.length === 0) {
      showToast("Chọn ít nhất 1 đồng đội để lập nhóm chat.", "info");
      return;
    }
    setCreatingGroup(true);
    try {
      const res = await fetch("/api/chat/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "GROUP",
          name: groupName,
          description: groupDesc || null,
          allowAnonymous: groupAllowAnon,
          participantIds: groupMemberIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không tạo được nhóm chat.", "error");
        return;
      }
      const created: ChatRoomSummary = data.room;
      setGroupName("");
      setGroupDesc("");
      setGroupMemberIds([]);
      setGroupAllowAnon(true);
      showToast(`Đã tạo nhóm "${created.name}".`);
      onCreated(created);
    } finally {
      setCreatingGroup(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />
      <form
        onSubmit={handleCreateGroup}
        className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto clay-card rounded-[24px] shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900">
            ⚓ Tạo Nhóm Chat Mới
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tên nhóm *
            </label>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="VD: Team Quay Dựng Olympic AI"
              className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mô tả ngắn (tùy chọn)
            </label>
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="VD: Chốt kịch bản, gửi footage & feedback nhanh"
              className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs font-semibold text-indigo-900 cursor-pointer">
            <input
              type="checkbox"
              checked={groupAllowAnon}
              onChange={(e) => setGroupAllowAnon(e.target.checked)}
            />
            <span>
              🕵️ Cho phép thành viên bật <strong>Chế độ Ẩn danh</strong> trong nhóm này
            </span>
          </label>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700">
                Chọn thành viên tham gia ({groupMemberIds.length}/{teammates.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setGroupMemberIds(
                    groupMemberIds.length === teammates.length
                      ? []
                      : teammates.map((m) => m.id)
                  )
                }
                className="text-xs font-bold text-sky-600 hover:underline cursor-pointer"
              >
                {groupMemberIds.length === teammates.length
                  ? "Bỏ chọn hết"
                  : "Chọn cả băng"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {teammates.map((m) => {
                const checked = groupMemberIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setGroupMemberIds((prev) =>
                        checked
                          ? prev.filter((id) => id !== m.id)
                          : [...prev, m.id]
                      )
                    }
                    className={`flex items-center justify-between gap-2 rounded-xl border-2 px-2.5 py-2 text-left transition cursor-pointer ${
                      checked
                        ? "border-amber-400 bg-amber-50"
                        : "border-slate-200 bg-white hover:border-sky-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PirateAvatar
                        name={m.name}
                        color={m.avatarColor}
                        scope={m.departmentScope}
                        pirateCharacter={m.pirateCharacter}
                        size="sm"
                        animate={false}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {m.name}
                        </div>
                      </div>
                    </div>
                    {checked && (
                      <Check className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={creatingGroup}
            className="rounded-xl bg-gradient-to-r from-red-500 to-amber-500 hover:from-red-600 hover:to-amber-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
          >
            {creatingGroup ? "Đang tạo..." : "Lập nhóm ngay"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ChatGroupSettingsModal({
  open,
  activeRoom,
  currentUserId,
  currentUserRole,
  teammates,
  onClose,
  onRoomUpdated,
  onLeftRoom,
}: {
  open: boolean;
  activeRoom: ChatRoomSummary | null;
  currentUserId: string;
  currentUserRole: UserRole;
  teammates: ChatParticipantUser[];
  onClose: () => void;
  onRoomUpdated: (roomId: string, updated: Partial<ChatRoomSummary>) => void;
  onLeftRoom: (roomId: string) => Promise<void>;
}) {
  const { showToast } = useToast();
  const [editGroupName, setEditGroupName] = useState(activeRoom?.name || "");
  const [editGroupAllowAnon, setEditGroupAllowAnon] = useState(
    activeRoom?.allowAnonymous ?? true
  );
  const [addMemberId, setAddMemberId] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const [prevSyncKey, setPrevSyncKey] = useState<string>(
    `${open ? "1" : "0"}:${activeRoom?.id || ""}`
  );

  const syncKey = `${open ? "1" : "0"}:${activeRoom?.id || ""}`;
  if (prevSyncKey !== syncKey) {
    setPrevSyncKey(syncKey);
    if (open && activeRoom) {
      setEditGroupName(activeRoom.name || "");
      setEditGroupAllowAnon(activeRoom.allowAnonymous);
      setAddMemberId("");
    }
  }

  const nonMemberTeammates = useMemo(() => {
    if (!activeRoom) return [];
    const existingIds = new Set(activeRoom.participants.map((p) => p.userId));
    return teammates.filter((u) => !existingIds.has(u.id));
  }, [activeRoom, teammates]);

  if (!open || !activeRoom || activeRoom.type !== "GROUP") return null;

  const isRoomAdminOrLeader = Boolean(
    currentUserRole === "LEADER" ||
      activeRoom.participants.find((p) => p.userId === currentUserId)?.isAdmin
  );

  async function handleUpdateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    setSavingGroup(true);
    try {
      const res = await fetch(`/api/chat/rooms/${activeRoom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editGroupName,
          allowAnonymous: editGroupAllowAnon,
          addUserIds: addMemberId ? [addMemberId] : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không cập nhật được nhóm.", "error");
        return;
      }
      if (data.room) {
        onRoomUpdated(activeRoom.id, data.room);
      }
      setAddMemberId("");
      showToast("Đã cập nhật nhóm chat.");
      onClose();
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleRemoveParticipant(targetUserId: string) {
    if (!activeRoom) return;
    const res = await fetch(`/api/chat/rooms/${activeRoom.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ removeUserId: targetUserId }),
    });
    const data = await res.json();
    if (res.ok && data.room) {
      onRoomUpdated(activeRoom.id, data.room);
      showToast("Đã xóa thành viên khỏi nhóm.", "info");
    } else {
      showToast(data.error || "Không xóa được thành viên.", "error");
    }
  }

  async function handleLeave() {
    if (!activeRoom) return;
    const res = await fetch(`/api/chat/rooms/${activeRoom.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leaveRoom: true }),
    });
    const data = await res.json();
    if (res.ok) {
      onClose();
      await onLeftRoom(activeRoom.id);
      showToast("Bạn đã rời nhóm chat.", "info");
    } else {
      showToast(data.error || "Không thể rời nhóm này.", "error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={onClose}
      />
      <form
        onSubmit={handleUpdateGroup}
        className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto clay-card rounded-[24px] shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900">
            ⚙️ Nhóm: {activeRoom.name}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isRoomAdminOrLeader && (
          <div className="space-y-3 bg-amber-50/50 border border-amber-200/80 rounded-xl p-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tên nhóm
              </label>
              <input
                type="text"
                required
                value={editGroupName}
                onChange={(e) => setEditGroupName(e.target.value)}
                className="w-full rounded-2xl border border-blue-100/90 bg-white shadow-sm px-3 py-1.5 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-indigo-900 cursor-pointer">
              <input
                type="checkbox"
                checked={editGroupAllowAnon}
                onChange={(e) => setEditGroupAllowAnon(e.target.checked)}
              />
              <span>🕵️ Cho phép gửi tin nhắn ẩn danh trong nhóm</span>
            </label>

            {nonMemberTeammates.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={addMemberId}
                  onChange={(e) => setAddMemberId(e.target.value)}
                  className="flex-1 rounded-2xl border border-blue-100/90 bg-white shadow-sm px-2.5 py-1.5 text-xs"
                >
                  <option value="">-- Chọn đồng đội thêm vào nhóm --</option>
                  {nonMemberTeammates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <div>
          <div className="text-xs font-bold text-slate-700 mb-2">
            Thành viên trong nhóm ({activeRoom.participants.length})
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {activeRoom.participants.map((p) => (
              <div
                key={p.userId}
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-100 bg-[#FFFDF7] px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PirateAvatar
                    name={p.user.name}
                    color={p.user.avatarColor}
                    scope={p.user.departmentScope}
                    pirateCharacter={p.user.pirateCharacter}
                    size="sm"
                    animate={false}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {p.user.name}
                      {p.isAdmin && (
                        <span className="ml-1.5 rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px]">
                          Trưởng nhóm
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {isRoomAdminOrLeader &&
                  p.userId !== activeRoom.createdById &&
                  p.userId !== currentUserId && (
                    <button
                      type="button"
                      onClick={() => handleRemoveParticipant(p.userId)}
                      className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                    >
                      Mời ra
                    </button>
                  )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {!activeRoom.isPinned ? (
            <button
              type="button"
              onClick={handleLeave}
              className="rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Rời nhóm
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              Kênh ghim mặc định của toàn băng
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Đóng
            </button>
            {isRoomAdminOrLeader && (
              <button
                type="submit"
                disabled={savingGroup}
                className="rounded-xl clay-btn-ocean px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                {savingGroup ? "Đang lưu..." : "Lưu cài đặt"}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

export interface ChatLightboxItem {
  kind: "IMAGE" | "VIDEO";
  url: string;
  downloadUrl?: string;
  fileName?: string | null;
  sizeBytes?: number;
}

export function ChatMediaLightbox({
  items,
  index,
  onChangeIndex,
  onClose,
}: {
  items: ChatLightboxItem[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const safeIndex =
    items.length > 0 ? Math.max(0, Math.min(index, items.length - 1)) : 0;
  const current = items[safeIndex] ?? null;

  useEffect(() => {
    if (items.length === 0) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && items.length > 1) {
        onChangeIndex((safeIndex - 1 + items.length) % items.length);
      } else if (e.key === "ArrowRight" && items.length > 1) {
        onChangeIndex((safeIndex + 1) % items.length);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [items.length, safeIndex, onChangeIndex, onClose]);

  if (!current) return null;

  const hasMultiple = items.length > 1;

  return (
    <div
      data-testid="chat-media-lightbox"
      className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-between p-3 sm:p-5"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="w-full max-w-5xl flex items-center justify-between gap-2 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 min-w-0">
          {hasMultiple && (
            <span
              data-testid="chat-lightbox-counter"
              className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-extrabold tabular-nums shrink-0"
            >
              {safeIndex + 1} / {items.length}
            </span>
          )}
          <span className="text-xs sm:text-sm font-semibold text-white/90 truncate">
            {current.fileName ||
              (current.kind === "VIDEO" ? "Video đính kèm" : "Hình ảnh đính kèm")}
          </span>
          {current.sizeBytes && current.sizeBytes > 0 ? (
            <span className="hidden sm:inline text-[11px] text-white/60 shrink-0">
              • {formatMediaFileSize(current.sizeBytes)}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={current.downloadUrl || current.url}
            download={current.fileName || undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition"
            title="Tải xuống"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tải về</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem phóng to"
            className="rounded-full bg-white/15 hover:bg-white/25 text-white p-2 cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewer */}
      <div
        className="relative flex-1 w-full max-w-6xl flex items-center justify-center my-2 min-h-0"
        onClick={(e) => e.stopPropagation()}
      >
        {hasMultiple && (
          <button
            type="button"
            data-testid="chat-lightbox-prev"
            onClick={() =>
              onChangeIndex((safeIndex - 1 + items.length) % items.length)
            }
            aria-label="Tệp trước"
            className="absolute left-1 sm:left-3 z-10 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {current.kind === "VIDEO" ? (
          <video
            key={current.url}
            src={current.url}
            controls
            autoPlay
            playsInline
            className="max-w-full max-h-[76vh] rounded-2xl shadow-2xl bg-black"
          />
        ) : (
          <Image
            key={current.url}
            src={current.url}
            alt={current.fileName || "Phóng to ảnh"}
            width={1600}
            height={1200}
            unoptimized
            className="max-w-full max-h-[76vh] w-auto h-auto rounded-2xl shadow-2xl object-contain"
          />
        )}

        {hasMultiple && (
          <button
            type="button"
            data-testid="chat-lightbox-next"
            onClick={() => onChangeIndex((safeIndex + 1) % items.length)}
            aria-label="Tệp tiếp theo"
            className="absolute right-1 sm:right-3 z-10 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Thumbnail Strip */}
      {hasMultiple ? (
        <div
          className="flex items-center gap-1.5 max-w-full overflow-x-auto py-1 px-2 rounded-2xl bg-black/40 border border-white/10 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((item, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                onClick={() => onChangeIndex(idx)}
                className={`relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 cursor-pointer transition ${
                  active
                    ? "border-amber-400 scale-105"
                    : "border-transparent opacity-65 hover:opacity-100"
                }`}
              >
                {item.kind === "VIDEO" ? (
                  <div className="w-full h-full bg-slate-900 text-amber-300 flex items-center justify-center">
                    <Film className="w-5 h-5" />
                  </div>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={item.url}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="h-2 shrink-0" />
      )}
    </div>
  );
}

export function ChatImageLightbox({
  imageUrl,
  onClose,
}: {
  imageUrl: string | null;
  onClose: () => void;
}) {
  if (!imageUrl) return null;
  return (
    <ChatMediaLightbox
      items={[{ kind: "IMAGE", url: imageUrl }]}
      index={0}
      onChangeIndex={() => {}}
      onClose={onClose}
    />
  );
}
