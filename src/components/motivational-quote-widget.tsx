"use client";

import { useEffect, useState } from "react";
import {
  Sparkles,
  RefreshCw,
  Heart,
  Pin,
  Plus,
  Send,
  X,
} from "lucide-react";
import { useToast } from "@/components/toast-provider";
import type { MotivationalQuoteItem } from "@/types/crm";

const QUOTES_CACHE_TTL_MS = 5 * 60_000;
let cachedQuotesEntry: {
  fetchedAt: number;
  quotes: MotivationalQuoteItem[];
} | null = null;

export function MotivationalQuoteWidget({
  toneMode = "PIRATE",
  compact = false,
}: {
  toneMode?: string;
  compact?: boolean;
}) {
  const { showToast } = useToast();
  const [quotes, setQuotes] = useState<MotivationalQuoteItem[]>(
    () => cachedQuotesEntry?.quotes ?? []
  );
  const [idx, setIdx] = useState(0);
  const [adding, setAdding] = useState(false);
  const [newContent, setNewContent] = useState("");
  const [newAuthor, setNewAuthor] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (
      cachedQuotesEntry &&
      Date.now() - cachedQuotesEntry.fetchedAt < QUOTES_CACHE_TTL_MS
    ) {
      return;
    }
    let active = true;
    fetch("/api/quotes")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.quotes) return;
        cachedQuotesEntry = { fetchedAt: Date.now(), quotes: data.quotes };
        setQuotes(data.quotes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const current = quotes[idx] || null;

  function nextQuote() {
    if (quotes.length <= 1) return;
    setIdx((prev) => (prev + 1) % quotes.length);
  }

  async function reactQuote(action: "LIKE" | "PIN") {
    if (!current) return;
    const res = await fetch("/api/quotes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.id, action }),
    });
    const data = await res.json();
    if (res.ok && data.quote) {
      setQuotes((prev) => {
        const next = prev.map((q) => {
          if (q.id === data.quote.id) return data.quote;
          return action === "PIN" ? { ...q, isPinned: false } : q;
        });
        cachedQuotesEntry = { fetchedAt: Date.now(), quotes: next };
        return next;
      });
      if (action === "PIN") {
        setIdx(0);
        showToast("Đã ghim câu quote này cho cả team cùng xem!");
      }
    }
  }

  async function handleAddQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!newContent.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: newContent,
          authorLabel: newAuthor || undefined,
          tone: toneMode,
          isPinned: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.quote) {
        setQuotes((prev) => {
          const next = [
            data.quote,
            ...prev.map((q) => ({ ...q, isPinned: false })),
          ];
          cachedQuotesEntry = { fetchedAt: Date.now(), quotes: next };
          return next;
        });
        setIdx(0);
        setNewContent("");
        setNewAuthor("");
        setAdding(false);
        showToast("Đã thả quote động lực lên bảng team!");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={`rounded-2xl border-2 border-amber-300/80 bg-gradient-to-r from-amber-50 via-yellow-50/70 to-sky-50 ${
        compact ? "p-3.5" : "p-4 sm:p-5"
      } shadow-sm`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-600 text-white shadow-sm flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                ⚡ Góc Quotes Động Lực Hôm Nay
              </span>
              {current?.isPinned && (
                <span className="rounded-full bg-amber-200/80 text-amber-900 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap shrink-0">
                  📌 Đang ghim
                </span>
              )}
            </div>
            {current ? (
              <div className="mt-1 space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">
                  &ldquo;{current.content}&rdquo;
                </p>
                <div className="text-[11px] text-slate-600 font-medium">
                  — {current.authorLabel}
                  {current.createdBy ? ` (gửi bởi ${current.createdBy.name})` : ""}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-1">
                Đang tải nguồn năng lượng cho cả team...
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t border-amber-200/60 sm:border-t-0">
          {current && (
            <>
              <button
                type="button"
                onClick={() => reactQuote("LIKE")}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-600 cursor-pointer"
                title="Thả tim tiếp lửa"
              >
                <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                {current.likes}
              </button>
              <button
                type="button"
                onClick={() => reactQuote("PIN")}
                className="p-1.5 rounded-2xl border border-blue-100/90 bg-white shadow-sm hover:bg-amber-100 text-amber-700 cursor-pointer"
                title="Ghim câu này lên đầu"
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={nextQuote}
                className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                title="Đổi câu quote khác"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl clay-btn-ocean px-2.5 py-1.5 text-xs font-bold cursor-pointer"
          >
            {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            Viết Quote
          </button>
        </div>
      </div>

      {adding && (
        <form
          onSubmit={handleAddQuote}
          className="mt-3 pt-3 border-t border-amber-200/80 grid grid-cols-1 sm:grid-cols-12 gap-2"
        >
          <input
            type="text"
            required
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Nhập câu động lực, meme vui hoặc lời nhắn gửi đồng đội..."
            className="sm:col-span-7 rounded-2xl border border-blue-100/90 bg-white shadow-sm px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={newAuthor}
            onChange={(e) => setNewAuthor(e.target.value)}
            placeholder="Tác giả / Biệt danh (tuỳ chọn)"
            className="sm:col-span-3 rounded-2xl border border-blue-100/90 bg-white shadow-sm px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Ghim ngay
          </button>
        </form>
      )}
    </div>
  );
}
