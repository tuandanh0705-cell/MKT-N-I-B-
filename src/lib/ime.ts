import { useCallback, useEffect, useRef } from "react";
import type React from "react";

/**
 * Kiểm tra sự kiện bàn phím có đang thuộc phiên gõ tiếng Việt / IME
 * (macOS Telex / Simple Telex / VNI, OpenKey, EVKey, CJK...) hay không.
 *
 * - Chrome / Firefox / Edge: `nativeEvent.isComposing === true` và `keyCode === 229`.
 * - Safari (WebKit trên macOS): bắn `compositionend` TRƯỚC `keydown`, nên `isComposing`
 *   đã chuyển về `false` nhưng `keyCode` vẫn là `229` và vừa kết thúc composition trong < 35ms.
 */
export function isImeComposingKeyEvent(
  e: React.KeyboardEvent,
  composingRef?: React.RefObject<boolean>,
  lastCompositionEndAtRef?: React.RefObject<number>
): boolean {
  const native = e.nativeEvent;
  if (native.isComposing || e.key === "Process") return true;
  if (native.keyCode === 229 || e.keyCode === 229 || e.which === 229) {
    return true;
  }
  if (composingRef?.current) return true;
  if (
    lastCompositionEndAtRef?.current &&
    typeof performance !== "undefined" &&
    performance.now() - lastCompositionEndAtRef.current < 35
  ) {
    return true;
  }
  return false;
}

/**
 * Tách từ cuối cùng của câu vừa gửi để nhận diện trường hợp macOS IME
 * xả ngược chữ cuối đang gõ dở vào ô trống ngay sau khi xóa draft.
 */
export function extractLastWord(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1] ?? "";
}

/**
 * Hook bảo vệ ô chat/feedback khỏi lỗi nhảy chữ cuối & gửi tách tin trên macOS:
 * 1. Chặn phím Enter kích hoạt gửi khi bộ gõ macOS chưa chốt từ (isComposing / keyCode 229 / Safari race).
 * 2. Đọc giá trị DOM mới nhất trước khi gửi để không bao giờ rớt chữ cuối khi bấm nút Gửi.
 * 3. Xóa trắng ô nhập an toàn & chặn IME xả ngược chữ cuối vào ô trống trong < 80ms sau khi gửi.
 */
export function useImeComposerGuard(
  setDraft: React.Dispatch<React.SetStateAction<string>>,
  getInputEl: () => HTMLTextAreaElement | HTMLInputElement | null
) {
  const isComposingRef = useRef(false);
  const lastCompositionEndAtRef = useRef(0);
  const lastClearedAtRef = useRef(0);
  const lastSentTailWordRef = useRef("");
  const getInputElRef = useRef(getInputEl);
  useEffect(() => {
    getInputElRef.current = getInputEl;
  }, [getInputEl]);

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
  }, []);

  const handleCompositionEnd = useCallback(
    (e: React.CompositionEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      isComposingRef.current = false;
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      lastCompositionEndAtRef.current = now;

      // Nếu vừa gửi & xóa ô nhập (< 80ms), bỏ qua compositionend trễ từ macOS IME
      // để chữ cuối không nhảy ngược lại vào ô trống.
      if (lastClearedAtRef.current > 0 && now - lastClearedAtRef.current < 80) {
        e.currentTarget.value = "";
        setDraft("");
        return;
      }
      setDraft(e.currentTarget.value);
    },
    [setDraft]
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      const nextVal = e.target.value;
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();

      // Lớp bảo vệ phụ: chặn trường hợp bộ gõ macOS xả lại đúng chữ cuối vừa gửi
      // hoặc ký tự xuống dòng `\n` thừa rơi lại ngay sau khi bấm Enter (< 80ms)
      const trimmedNext = nextVal.trim();
      const isGhostTailWord = Boolean(
        lastSentTailWordRef.current &&
          trimmedNext === lastSentTailWordRef.current
      );
      const isStrayNewlineAfterSend =
        nextVal.length > 0 && trimmedNext === "" && /[\r\n]/.test(nextVal);
      if (
        lastClearedAtRef.current > 0 &&
        now - lastClearedAtRef.current < 80 &&
        (isGhostTailWord || isStrayNewlineAfterSend)
      ) {
        e.target.value = "";
        setDraft("");
        return;
      }

      setDraft(nextVal);
    },
    [setDraft]
  );

  const isImeEvent = useCallback(
    (e: React.KeyboardEvent) =>
      isImeComposingKeyEvent(e, isComposingRef, lastCompositionEndAtRef),
    []
  );

  const readLatestDraft = useCallback((fallbackDraft: string) => {
    const el = getInputElRef.current();
    if (el) return el.value;
    return fallbackDraft;
  }, []);

  const clearDraftSafely = useCallback(
    (sentText?: string) => {
      const el = getInputElRef.current();
      const wasComposing = isComposingRef.current;
      const wasFocused = Boolean(el && document.activeElement === el);
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();

      lastClearedAtRef.current = now;
      lastSentTailWordRef.current = sentText ? extractLastWord(sentText) : "";

      if (wasComposing && el) {
        // Ép bộ gõ macOS kết thúc phiên compose trước khi xóa trắng ô nhập
        el.blur();
      }
      isComposingRef.current = false;
      setDraft("");
      if (wasComposing && el) {
        el.value = "";
        requestAnimationFrame(() => {
          if (
            lastClearedAtRef.current === now &&
            (!el.value.trim() || el.value.trim() === lastSentTailWordRef.current)
          ) {
            el.value = "";
            setDraft("");
          }
          if (wasFocused) {
            el.focus();
          }
        });
      }
    },
    [setDraft]
  );

  return {
    handleCompositionStart,
    handleCompositionEnd,
    handleChange,
    isImeEvent,
    readLatestDraft,
    clearDraftSafely,
  };
}
