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
 * Hook bảo vệ ô chat/feedback khỏi lỗi nhảy chữ cuối & gửi tách tin trên macOS,
 * đồng thời hỗ trợ bấm 1 lần Enter gửi luôn mà không cần bấm 2 lần:
 * 1. Khi nhấn Enter lúc từ cuối tiếng Việt vẫn đang gạch chân (macOS Telex/VNI),
 *    tự động ép bộ gõ chốt từ sạch (`blur`), đợi `compositionend` đóng xong (<1-2ms)
 *    rồi mới đọc câu hoàn chỉnh, gửi đúng 1 tin, xóa trắng ô nhập và trả focus lại ngay.
 * 2. Chống gửi trùng nếu trình duyệt bắn 2 sự kiện keydown liên tiếp cho cùng 1 cú Enter.
 * 3. Chặn IME xả ngược chữ cuối hoặc ký tự `\n` thừa vào ô trống trong < 80ms sau khi gửi.
 */
export function useImeComposerGuard(
  setDraft: React.Dispatch<React.SetStateAction<string>>,
  getInputEl: () => HTMLTextAreaElement | HTMLInputElement | null
) {
  const isComposingRef = useRef(false);
  const lastCompositionEndAtRef = useRef(0);
  const lastClearedAtRef = useRef(0);
  const lastSentTailWordRef = useRef("");
  const pendingSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSendCallbackRef = useRef<(() => void) | null>(null);
  const getInputElRef = useRef(getInputEl);

  useEffect(() => {
    getInputElRef.current = getInputEl;
  }, [getInputEl]);

  useEffect(() => {
    return () => {
      if (pendingSendTimerRef.current) {
        clearTimeout(pendingSendTimerRef.current);
      }
    };
  }, []);

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
  }, []);

  const handleCompositionEnd = useCallback(
    (e: React.CompositionEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      isComposingRef.current = false;
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      lastCompositionEndAtRef.current = now;

      // Nếu người dùng vừa nhấn Enter 1 lần trên macOS để chốt từ cuối & gửi luôn:
      // Đợi 0ms cho DOM chốt xong giá trị mới nhất rồi gửi ngay (không cần bấm Enter lần 2).
      if (pendingSendCallbackRef.current) {
        const flush = pendingSendCallbackRef.current;
        pendingSendCallbackRef.current = null;
        if (pendingSendTimerRef.current) {
          clearTimeout(pendingSendTimerRef.current);
          pendingSendTimerRef.current = null;
        }
        setDraft(e.currentTarget.value);
        pendingSendTimerRef.current = setTimeout(() => {
          pendingSendTimerRef.current = null;
          flush();
        }, 0);
        return;
      }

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

  const handleEnterToSend = useCallback(
    (
      e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>,
      onSend: (committedText: string) => void | Promise<void>
    ) => {
      const isEnterKey =
        e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter";
      if (!isEnterKey || e.shiftKey) return;

      e.preventDefault();

      // Đang chờ chốt IME từ cú Enter ngay trước đó -> bỏ qua keydown lặp (chống gửi 2 tin)
      if (pendingSendCallbackRef.current || pendingSendTimerRef.current) {
        return;
      }

      const el = e.currentTarget;
      const isIme = isImeComposingKeyEvent(
        e,
        isComposingRef,
        lastCompositionEndAtRef
      );

      if (!isIme) {
        void onSend(el.value.trim());
        return;
      }

      // macOS Vietnamese Telex / VNI / Safari:
      // 1 lần Enter chốt gọn từ cuối đang gạch chân rồi gửi luôn, không phải bấm 2 lần!
      const wasFocused =
        typeof document !== "undefined" && document.activeElement === el;
      const wasComposing = isComposingRef.current || e.nativeEvent.isComposing;

      const flushSend = () => {
        pendingSendCallbackRef.current = null;
        if (pendingSendTimerRef.current) {
          clearTimeout(pendingSendTimerRef.current);
          pendingSendTimerRef.current = null;
        }
        const finalText = el.value.trim();
        void onSend(finalText);
        if (wasFocused) {
          requestAnimationFrame(() => {
            if (
              lastClearedAtRef.current > 0 &&
              (!el.value.trim() ||
                el.value.trim() === lastSentTailWordRef.current)
            ) {
              el.value = "";
              setDraft("");
            }
            el.focus();
          });
        }
      };

      pendingSendCallbackRef.current = flushSend;
      if (wasComposing) {
        el.blur();
      }

      // Nếu compositionend đã bắn trước keydown (Safari WebKit) -> gửi ngay sau 0ms;
      // nếu vừa blur để ép Chrome macOS bắn compositionend -> fallback tối đa 30ms.
      pendingSendTimerRef.current = setTimeout(
        () => {
          pendingSendTimerRef.current = null;
          if (pendingSendCallbackRef.current) {
            flushSend();
          }
        },
        wasComposing ? 30 : 0
      );
    },
    [setDraft]
  );

  return {
    handleCompositionStart,
    handleCompositionEnd,
    handleChange,
    handleEnterToSend,
    isImeEvent,
    readLatestDraft,
    clearDraftSafely,
  };
}
