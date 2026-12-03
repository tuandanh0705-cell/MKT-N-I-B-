"use client";

import { useState } from "react";
import { BookOpenCheck, Bot, KeyRound, X } from "lucide-react";
import { GeminiSettingsPanel } from "@/components/gemini-settings-modal";
import { QcStandardsManagerPanel } from "@/components/qc-standards-manager-modal";
import type { GeminiConfigInfo } from "@/lib/gemini-shared";
import type { SimpleProject } from "@/types/crm";

export type AiAndStandardsTab = "STANDARDS" | "GEMINI";

interface AiAndStandardsModalProps {
  open: boolean;
  initialTab?: AiAndStandardsTab;
  initialConfig: GeminiConfigInfo;
  projects: SimpleProject[];
  onClose: () => void;
  onConfigSaved: (nextConfig: GeminiConfigInfo) => void;
  onStandardsChanged?: (activeCount: number, includeDefaultQc: boolean) => void;
}

/**
 * Popup gộp dành riêng cho Leader:
 * Tab 1: Tài liệu Tiêu chuẩn QC
 * Tab 2: API Key & Model Google Gemini AI
 */
export function AiAndStandardsModal({
  open,
  initialTab = "STANDARDS",
  initialConfig,
  projects,
  onClose,
  onConfigSaved,
  onStandardsChanged,
}: AiAndStandardsModalProps) {
  const [activeTab, setActiveTab] = useState<AiAndStandardsTab>(initialTab);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
  if (open !== prevOpen || initialTab !== prevInitialTab) {
    setPrevOpen(open);
    setPrevInitialTab(initialTab);
    if (open) setActiveTab(initialTab);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 clay-backdrop flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`w-full ${
          activeTab === "STANDARDS" ? "max-w-5xl" : "max-w-xl"
        } clay-modal rounded-[28px] overflow-hidden my-auto max-h-[92vh] flex flex-col transition-all`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3.5 clay-sidebar !rounded-none !border-0 text-white space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-2xl bg-white/20 border border-white/25 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-amber-200" />
              </span>
              <div>
                <h3 className="font-display text-base sm:text-lg font-black">
                  Cài đặt Gemini AI &amp; Tiêu chuẩn QC (Chỉ Leader)
                </h3>
                <p className="text-[11px] sm:text-xs text-blue-100/90">
                  Quản lý API Key, Model và bộ tiêu chí chấm Output dùng chung cho toàn đội ngũ
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-white/15 hover:bg-white/25 p-2 text-white cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="inline-flex rounded-2xl bg-white/15 p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("STANDARDS")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                activeTab === "STANDARDS"
                  ? "clay-nav-active"
                  : "text-white/90 hover:bg-white/15"
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              Tài liệu Tiêu chuẩn QC ({initialConfig.activeStandardsCount ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("GEMINI")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                activeTab === "GEMINI"
                  ? "clay-nav-active"
                  : "text-white/90 hover:bg-white/15"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              API Key &amp; Model ({initialConfig.model})
            </button>
          </div>
        </div>

        {activeTab === "STANDARDS" ? (
          <QcStandardsManagerPanel
            projects={projects}
            onClose={onClose}
            onStandardsChanged={onStandardsChanged}
          />
        ) : (
          <div className="overflow-y-auto">
            <GeminiSettingsPanel
              key={`${initialConfig.model}-${initialConfig.source}-${initialConfig.maskedKey || ""}`}
              initialConfig={initialConfig}
              onClose={onClose}
              onSaved={onConfigSaved}
              closeOnSave={false}
            />
          </div>
        )}
      </div>
    </div>
  );
}
