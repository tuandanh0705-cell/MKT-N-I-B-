"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface FilterSelectOption {
  value: string;
  label: string;
}

interface FilterSelectDropdownProps {
  value: string;
  options: FilterSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  leadingIcon?: React.ReactNode;
  wrapperClassName?: string;
  compact?: boolean;
  buttonClassName?: string;
  chevronClassName?: string;
}

export function FilterSelectDropdown({
  value,
  options,
  onChange,
  ariaLabel,
  leadingIcon,
  wrapperClassName = "w-full",
  compact = false,
  buttonClassName = "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
  chevronClassName = "text-slate-400",
}: FilterSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const selected =
    options.find((opt) => opt.value === value) ?? options[0] ?? null;

  function computePos() {
    const btn = btnRef.current;
    if (!btn || typeof window === "undefined") return null;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 176), window.innerWidth - 24);
    const clampedLeft = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - width - 12)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(options.length * 34 + 12, 260);
    const top =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight
        ? rect.top - estimatedHeight - 6
        : rect.bottom + 6;
    return { top, left: clampedLeft, width };
  }

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function handleReposition() {
      const next = computePos();
      if (next) setMenuPos(next);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options.length]);

  return (
    <div ref={rootRef} className={`relative ${wrapperClassName}`}>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            setMenuPos(computePos());
            setOpen(true);
          }
        }}
        className={`${
          compact
            ? "inline-flex items-center justify-between gap-1.5"
            : "w-full h-8 rounded-xl px-2.5 flex items-center justify-between gap-1.5"
        } border text-xs font-semibold cursor-pointer transition focus:outline-none focus:ring-2 focus:ring-blue-200 shadow-2xs ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          {leadingIcon}
          <span className="truncate">{selected?.label ?? ""}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          } ${chevronClassName}`}
        />
      </button>

      {open && menuPos && (
        <div
          role="listbox"
          style={{
            top: menuPos.top,
            left: menuPos.left,
            minWidth: menuPos.width,
          }}
          className="fixed z-[200] max-h-64 overflow-y-auto rounded-[20px] clay-popover p-1.5 space-y-0.5 text-xs"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full rounded-xl px-2.5 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                  isSelected
                    ? "bg-blue-50 text-blue-800 font-extrabold"
                    : "text-slate-700 hover:bg-slate-50 font-semibold"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
