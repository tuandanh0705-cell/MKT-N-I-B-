"use client";

import { AlertTriangle, Trash2, X } from "lucide-react";
import { getToneCopy } from "@/lib/tone";

interface ConfirmDeleteModalProps {
  open: boolean;
  itemName: string;
  description?: string;
  toneMode?: string | null;
  confirmLabel?: string;
  permanentWarning?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDeleteModal({
  open,
  itemName,
  description,
  toneMode,
  confirmLabel,
  permanentWarning = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDeleteModalProps) {
  if (!open) return null;
  const tone = getToneCopy(toneMode);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 clay-backdrop"
        onClick={loading ? undefined : onCancel}
      />
      <div className="relative z-10 w-full max-w-md rounded-[28px] clay-modal overflow-hidden">
        <div className="clay-kpi-peach px-5 py-4 flex items-center justify-between border-b border-rose-200/70">
          <div className="flex items-center gap-2.5 font-display font-black text-rose-950 text-sm sm:text-base">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-400 to-red-500 text-white clay-squircle flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <span>{tone.deleteConfirmTitle}</span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="p-1.5 rounded-full bg-white/80 hover:bg-white text-rose-700 shadow-sm cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="font-display text-sm sm:text-base font-black text-slate-900 leading-snug">
            {tone.deleteConfirmQuestion(itemName)}
          </p>
          {description && (
            <p className="text-xs sm:text-sm text-slate-600">{description}</p>
          )}
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs ${
              permanentWarning
                ? "clay-kpi-peach text-rose-800 font-bold"
                : "clay-kpi-sun text-amber-950 font-medium"
            }`}
          >
            {permanentWarning
              ? "Cảnh báo: Thao tác này xóa vĩnh viễn khỏi cơ sở dữ liệu và không thể hoàn tác!"
              : tone.restoreNote}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#F7FAFF] border-t border-blue-100/70 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="clay-pill rounded-2xl hover:bg-slate-50 px-4 py-2 text-xs font-extrabold text-slate-700 cursor-pointer transition"
          >
            Thôi giữ lại
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="clay-btn-primary rounded-2xl disabled:opacity-60 px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {loading
              ? "Đang xóa..."
              : confirmLabel || tone.deleteConfirmButton}
          </button>
        </div>
      </div>
    </div>
  );
}
