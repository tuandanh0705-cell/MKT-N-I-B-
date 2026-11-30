"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock, Search, X } from "lucide-react";
import { EMOJI_CATEGORIES, type EmojiCategory, type EmojiEntry } from "@/lib/chat-stickers";

const RECENT_CONTENT_ICONS_KEY = "meta_ecom_content_recent_icons_v1";

function normalizeVietnamese(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function readRecentIcons(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_CONTENT_ICONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, 16)
      : [];
  } catch {
    return [];
  }
}

function saveRecentIcon(icon: string): string[] {
  const prev = readRecentIcons();
  const next = [icon, ...prev.filter((i) => i !== icon)].slice(0, 16);
  try {
    window.localStorage.setItem(RECENT_CONTENT_ICONS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function makeEntries(list: Array<[string, string]>): EmojiEntry[] {
  return list.map(([emoji, keywords]) => ({ emoji, keywords }));
}

const CONTENT_MKT_CATEGORIES: EmojiCategory[] = [
  {
    id: "mkt_content",
    label: "Viết bài MKT & CTA",
    icon: "🔥",
    emojis: makeEntries([
      ["🔥", "lua hot chay noi bat hook fire"],
      ["🚨", "canh bao khan cap nong alert"],
      ["💥", "bung no soc dac biet boom"],
      ["⚡", "nhanh tia set flash sale"],
      ["🎯", "muc tieu trong tam target kpi"],
      ["🚀", "tang truong but pha launch rocket"],
      ["💡", "y tuong meo hay bi quyet tip idea"],
      ["✨", "lap lanh noi bat dep sparkle"],
      ["📣", "loa thong bao quang ba megaphone"],
      ["📢", "thong bao loa tin hot"],
      ["⚠️", "luu y canh bao quan trong warning"],
      ["🏆", "top 1 vo dich uy tin trophy"],
      ["🌟", "sao sang noi bat review 5 sao"],
      ["💎", "cao cap chat luong kim cuong"],
      ["💯", "100 phan tram chuan cam ket"],
      ["👑", "dinh cao thuong hieu crown"],
      ["🎉", "chuc mung su kien khai truong party"],
      ["🎁", "qua tang uu dai voucher gift"],
      ["✅", "tich xanh duyet xong checklist check"],
      ["☑️", "tich chon checklist"],
      ["✔️", "tich chuan ok"],
      ["❌", "sai tranh khong nen cross"],
      ["👉", "chi phai mui ten xem ngay cta"],
      ["👇", "chi xuong link ben duoi comment"],
      ["👆", "chi len tren"],
      ["📌", "ghim luu y quan trong pin"],
      ["📍", "dia chi chi nhanh showroom location"],
      ["📞", "dien thoai hotline goi ngay phone"],
      ["☎️", "so dien thoai tong dai"],
      ["📲", "lien he zalo inbox hotline"],
      ["📩", "inbox gui tin nhan email mail"],
      ["✉️", "email thu lien he"],
      ["🌐", "website trang web link web"],
      ["🔗", "duong dan link dang ky url"],
      ["💬", "binh luan comment inbox tu van"],
      ["🛒", "gio hang mua ngay dat hang shop"],
      ["🛍️", "mua sam san pham sale"],
      ["💰", "loi nhuan doanh thu gia tot tien"],
      ["💸", "tiet kiem chi phi giam gia"],
      ["📈", "tang truong bieu do doanh so"],
      ["📊", "so lieu bao cao thong ke"],
      ["⏰", "thoi gian gio mo cua deadline"],
      ["📅", "lich su kien ngay dien ra"],
      ["🏢", "cong ty van phong tru so"],
      ["📦", "san pham don hang giao hang"],
      ["🚚", "giao hang freeship van chuyen"],
      ["🤝", "hop tac dong hanh cam ket"],
      ["🆕", "moi ra mat new"],
      ["🆓", "mien phi free qua tang"],
      ["🔔", "theo doi bat thong bao"],
      ["⭐", "ngoi sao danh gia star"],
      ["❗", "cham than chu y"],
      ["❓", "cau hoi thac mac faq"],
      ["‼️", "cuc quan trong gap"],
    ]),
  },
  {
    id: "bullets_numbers",
    label: "Số thứ tự & Đầu dòng",
    icon: "1️⃣",
    emojis: makeEntries([
      ["1️⃣", "so 1 mot buoc 1"],
      ["2️⃣", "so 2 hai buoc 2"],
      ["3️⃣", "so 3 ba buoc 3"],
      ["4️⃣", "so 4 bon buoc 4"],
      ["5️⃣", "so 5 nam buoc 5"],
      ["6️⃣", "so 6 sau buoc 6"],
      ["7️⃣", "so 7 bay buoc 7"],
      ["8️⃣", "so 8 tam buoc 8"],
      ["9️⃣", "so 9 chin buoc 9"],
      ["🔟", "so 10 muoi buoc 10"],
      ["0️⃣", "so 0 khong"],
      ["#️⃣", "hashtag dau thang"],
      ["➡️", "mui ten phai arrow right"],
      ["⬅️", "mui ten trai arrow left"],
      ["⬇️", "mui ten xuong arrow down"],
      ["⬆️", "mui ten len arrow up"],
      ["▶️", "tam giac dau dong play"],
      ["⏩", "mui ten doi nhanh"],
      ["➤", "mui ten den dau dong bullet"],
      ["➢", "mui ten dau dong"],
      ["✦", "sao 4 canh dau dong"],
      ["★", "ngoi sao den dau dong"],
      ["•", "cham tron dau dong bullet"],
      ["❖", "hoa tiet dau dong"],
      ["🔹", "hinh thoi xanh duong nho"],
      ["🔸", "hinh thoi cam nho"],
      ["🔷", "hinh thoi xanh lon"],
      ["🔶", "hinh thoi cam lon"],
      ["▪️", "o vuong den nho dau dong"],
      ["▫️", "o vuong trang nho dau dong"],
      ["🔴", "cham do do"],
      ["🟠", "cham cam"],
      ["🟡", "cham vang"],
      ["🟢", "cham xanh la"],
      ["🔵", "cham xanh duong"],
      ["🟣", "cham tim"],
      ["⚫", "cham den"],
      ["⚪", "cham trang"],
      ["🟥", "o vuong do"],
      ["🟩", "o vuong xanh la"],
      ["🟦", "o vuong xanh duong"],
      ["🟨", "o vuong vang"],
      ["──────────", "duong ke ngang phan tach doan divider"],
      ["━━━━━━━━━━", "duong ke dam phan tach doan divider"],
    ]),
  },
];

const ALL_CONTENT_CATEGORIES: EmojiCategory[] = [
  ...CONTENT_MKT_CATEGORIES,
  ...EMOJI_CATEGORIES,
];

/**
 * Chèn icon / đoạn ký tự đúng tại vị trí con trỏ hiện tại trong <textarea>
 * và tự giữ focus ngay sau ký tự vừa chèn để người viết gõ nối tiếp mượt mà.
 */
export function insertTextAtTextareaCursor(
  textarea: HTMLTextAreaElement | null,
  currentValue: string,
  textToInsert: string,
  onChange: (nextValue: string) => void
) {
  if (!textarea) {
    onChange(`${currentValue}${textToInsert}`);
    return;
  }
  const start = textarea.selectionStart ?? currentValue.length;
  const end = textarea.selectionEnd ?? start;
  const nextValue =
    currentValue.slice(0, start) + textToInsert + currentValue.slice(end);
  onChange(nextValue);

  const nextCursor = start + textToInsert.length;
  window.requestAnimationFrame(() => {
    textarea.focus();
    try {
      textarea.setSelectionRange(nextCursor, nextCursor);
    } catch {
      // ignore selection error on detached input
    }
  });
}

interface ContentIconPickerProps {
  open: boolean;
  onClose: () => void;
  onSelectIcon: (icon: string) => void;
}

export function ContentIconPicker({
  open,
  onClose,
  onSelectIcon,
}: ContentIconPickerProps) {
  const [activeCategoryId, setActiveCategoryId] = useState<string>("mkt_content");
  const [searchQuery, setSearchQuery] = useState("");
  const [recentIcons, setRecentIcons] = useState<string[]>(() =>
    readRecentIcons()
  );

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const normalizedQuery = normalizeVietnamese(searchQuery.trim());

  const displayedEntries: EmojiEntry[] = useMemo(() => {
    if (normalizedQuery) {
      const matched: EmojiEntry[] = [];
      const seen = new Set<string>();
      for (const cat of ALL_CONTENT_CATEGORIES) {
        for (const entry of cat.emojis) {
          if (seen.has(entry.emoji)) continue;
          const haystack = normalizeVietnamese(
            `${entry.keywords} ${cat.label}`
          );
          if (
            haystack.includes(normalizedQuery) ||
            entry.emoji.includes(searchQuery.trim())
          ) {
            seen.add(entry.emoji);
            matched.push(entry);
          }
        }
      }
      return matched;
    }

    const activeCat =
      ALL_CONTENT_CATEGORIES.find((c) => c.id === activeCategoryId) ??
      ALL_CONTENT_CATEGORIES[0];
    return activeCat.emojis;
  }, [activeCategoryId, normalizedQuery, searchQuery]);

  if (!open) return null;

  function handlePick(icon: string) {
    setRecentIcons(saveRecentIcon(icon));
    onSelectIcon(icon);
  }

  return (
    <div
      data-testid="content-icon-picker"
      className="rounded-xl border border-blue-200 bg-white shadow-sm p-2.5 space-y-2"
    >
      {/* Thanh tìm kiếm + nút đóng */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm icon (vd: hot, mũi tên, tích, địa chỉ, điện thoại, số 1...)"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 focus:bg-white pl-8 pr-7 py-1 text-xs text-slate-800 focus:border-blue-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Xóa từ khóa tìm icon"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Đóng bảng Icon (Esc)"
          className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 p-1 text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Hàng Icon dùng gần đây */}
      {!normalizedQuery && recentIcons.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 border-b border-slate-100">
          <span
            title="Dùng gần đây"
            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400 shrink-0 pr-1"
          >
            <Clock className="w-3 h-3" />
            Gần đây:
          </span>
          {recentIcons.map((icon) => (
            <button
              key={`recent-${icon}`}
              type="button"
              onClick={() => handlePick(icon)}
              title={`Chèn ${icon}`}
              className="h-7 min-w-[28px] px-1 rounded-md hover:bg-blue-50 active:scale-95 text-base leading-none flex items-center justify-center cursor-pointer transition shrink-0"
            >
              {icon.length > 4 ? (
                <span className="text-[10px] font-mono text-slate-600">
                  {icon.slice(0, 4)}
                </span>
              ) : (
                icon
              )}
            </button>
          ))}
        </div>
      )}

      {/* Thanh chuyển danh mục Icon */}
      {!normalizedQuery && (
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {ALL_CONTENT_CATEGORIES.map((cat) => {
            const active = cat.id === activeCategoryId;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                title={cat.label}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold whitespace-nowrap transition cursor-pointer shrink-0 ${
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                }`}
              >
                <span className="text-xs leading-none">{cat.icon}</span>
                <span>
                  {cat.id === "mkt_content"
                    ? "MKT & CTA"
                    : cat.id === "bullets_numbers"
                      ? "Số & Đầu dòng"
                      : cat.label.split("&")[0].trim()}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Lưới chọn Icon */}
      <div className="max-h-[168px] overflow-y-auto pr-0.5">
        {displayedEntries.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-400">
            Không tìm thấy icon khớp với &ldquo;{searchQuery}&rdquo;. Thử từ khóa khác (vd: hot, tích, địa chỉ, số 1...).
          </p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {displayedEntries.map((entry) => {
              const isDivider = entry.emoji.length > 4;
              return (
                <button
                  key={`${activeCategoryId}-${entry.emoji}`}
                  type="button"
                  onClick={() => handlePick(entry.emoji)}
                  title={`${entry.emoji} — ${entry.keywords}`}
                  className={
                    isDivider
                      ? "h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-[11px] font-mono text-slate-700 flex items-center justify-center cursor-pointer transition active:scale-95"
                      : "w-8 h-8 rounded-lg hover:bg-blue-50 active:scale-95 text-[18px] leading-none flex items-center justify-center cursor-pointer transition"
                  }
                >
                  {isDivider ? entry.emoji.slice(0, 6) : entry.emoji}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-400">
        Bấm vào icon để chèn đúng vị trí con trỏ trong bài viết (có thể bấm liên tiếp nhiều icon).
      </p>
    </div>
  );
}
