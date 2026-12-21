"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isImeComposingKeyEvent } from "@/lib/ime";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  CalendarPlus,
  Check,
  ChevronDown,
  Columns3,
  Eraser,
  Italic,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  PaintBucket,
  Plus,
  Redo2,
  Rows3,
  Save,
  Strikethrough,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Type,
  Underline,
  Undo2,
  WrapText,
  X,
} from "lucide-react";
import {
  DEFAULT_COL_WIDTH,
  SHEET_BG_PALETTE,
  SHEET_FONT_SIZES,
  SHEET_MAX_COLS,
  SHEET_MAX_ROWS,
  SHEET_TEXT_PALETTE,
  applyStyleToRange,
  buildMergeLookup,
  cellKey,
  clampRange,
  clearRangeValues,
  colIndexToLetter,
  copyRangeAsTsv,
  createTemplateSheet,
  deleteColAt,
  deleteRowAt,
  expandRangeForMerges,
  formatRangeLabel,
  insertColAt,
  insertRowAt,
  mergeRange,
  pasteTsvIntoSheet,
  rangeHasMerge,
  setCellValue,
  unmergeRange,
  type MatrixSheetCellStyle,
  type MatrixSheetTab,
  type MatrixSheetTemplateKey,
  type MatrixSheetWorkbook,
  type SheetRange,
  type SheetTextAlign,
  type SheetVerticalAlign,
} from "@/lib/matrix-sheet";
import { useToast } from "@/components/toast-provider";
import type { TaskItem } from "@/types/crm";

interface MatrixSheetEditorProps {
  workbook: MatrixSheetWorkbook;
  saving?: boolean;
  tasks?: TaskItem[];
  onSaveWorkbook: (
    nextWorkbook: MatrixSheetWorkbook,
    toastMsg?: string
  ) => Promise<boolean>;
  onCreatePostFromCell?: (prefill: {
    title: string;
    topic: string;
    matrixIdeaId: string;
  }) => void;
  onOpenExistingPost?: (task: TaskItem) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  r: number;
  c: number;
}

const MAX_UNDO_HISTORY = 40;

const TEMPLATE_OPTIONS: Array<{
  key: MatrixSheetTemplateKey;
  title: string;
  desc: string;
}> = [
  {
    key: "BRAND_CONTENT",
    title: "Mẫu Brand Content (7 Tầng × Topic)",
    desc: "Độ sâu, Mục tiêu & các cột Topic xanh lá chuẩn",
  },
  {
    key: "GROUP_SEEDING",
    title: "Mẫu Ma trận Group & Seeding",
    desc: "Góc tiếp cận, Bài giá trị, Thảo luận & Comment điều hướng",
  },
  {
    key: "VIDEO_REELS",
    title: "Mẫu Ma trận Video / Reels",
    desc: "Nhóm nội dung, Hook 3s, Twist, Định dạng & CTA",
  },
  {
    key: "BLANK",
    title: "Bảng trống (8 dòng × 5 cột)",
    desc: "Tự thiết kế bố cục từ đầu tùy theo dự án",
  },
];

export function MatrixSheetEditor({
  workbook: externalWorkbook,
  saving = false,
  tasks = [],
  onSaveWorkbook,
  onCreatePostFromCell,
  onOpenExistingPost,
}: MatrixSheetEditorProps) {
  const { showToast } = useToast();

  // State cục bộ phản hồi tức thì 0ms + auto-save debounce
  const [wb, setWb] = useState<MatrixSheetWorkbook>(externalWorkbook);
  const [prevExternalRef, setPrevExternalRef] = useState(externalWorkbook);
  const [isDirty, setIsDirty] = useState(false);

  // Sync khi đổi kênh / đổi dự án từ bên ngoài
  if (prevExternalRef !== externalWorkbook) {
    setPrevExternalRef(externalWorkbook);
    if (!isDirty) {
      setWb(externalWorkbook);
    }
  }

  // Undo / Redo stack theo từng sheet
  const [undoStack, setUndoStack] = useState<MatrixSheetWorkbook[]>([]);
  const [redoStack, setRedoStack] = useState<MatrixSheetWorkbook[]>([]);

  // Selection & Editing
  const [selection, setSelection] = useState<SheetRange>({
    r1: 0,
    c1: 0,
    r2: 0,
    c2: 0,
  });
  const [anchorCell, setAnchorCell] = useState<{ r: number; c: number }>({
    r: 0,
    c: 0,
  });
  const [isDraggingSelection, setIsDraggingSelection] = useState(false);
  const [editingCell, setEditingCell] = useState<{ r: number; c: number } | null>(
    null
  );
  const [editDraft, setEditDraft] = useState("");

  // Popovers & UI states
  const [openMenu, setOpenMenu] = useState<
    "BG" | "FG" | "SIZE" | "ROW_COL" | "TEMPLATE" | null
  >(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const cellTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestWbRef = useRef<MatrixSheetWorkbook>(wb);
  useEffect(() => {
    latestWbRef.current = wb;
  }, [wb]);

  const activeSheet: MatrixSheetTab = useMemo(() => {
    return (
      wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0]
    );
  }, [wb]);

  const { anchorMap, coveredMap } = useMemo(
    () => buildMergeLookup(activeSheet.merges),
    [activeSheet.merges]
  );

  // Map nhanh các ô đã gắn với Task trong Lịch Đăng Bài
  const linkedTaskByIdeaId = useMemo(() => {
    const map = new Map<string, TaskItem>();
    for (const t of tasks) {
      if (t.matrixIdeaId) {
        map.set(t.matrixIdeaId, t);
      }
    }
    return map;
  }, [tasks]);

  const normSelection = useMemo(
    () => clampRange(selection, activeSheet.rows, activeSheet.cols),
    [selection, activeSheet.rows, activeSheet.cols]
  );

  const activeCellCoords = useMemo(() => {
    const r = Math.max(0, Math.min(activeSheet.rows - 1, anchorCell.r));
    const c = Math.max(0, Math.min(activeSheet.cols - 1, anchorCell.c));
    const cov = coveredMap.get(cellKey(r, c));
    if (cov) return { r: cov.r, c: cov.c };
    return { r, c };
  }, [anchorCell, activeSheet.rows, activeSheet.cols, coveredMap]);

  const activeCellObj =
    activeSheet.cells[cellKey(activeCellCoords.r, activeCellCoords.c)];
  const activeStyle: MatrixSheetCellStyle = activeCellObj?.s || {};
  const activeCellValue = activeCellObj?.v || "";

  const activeCellIdeaId = `sheet-${activeSheet.id}-${activeCellCoords.r}-${activeCellCoords.c}`;
  const activeLinkedTask = linkedTaskByIdeaId.get(activeCellIdeaId) || null;

  const canMergeSelection = useMemo(() => {
    const exp = expandRangeForMerges(normSelection, activeSheet.merges);
    return exp.r2 > exp.r1 || exp.c2 > exp.c1;
  }, [normSelection, activeSheet.merges]);

  const hasMergedInSelection = useMemo(
    () => rangeHasMerge(normSelection, activeSheet.merges),
    [normSelection, activeSheet.merges]
  );

  // Auto-save debounce
  const schedulePersist = useCallback(
    (nextWb: MatrixSheetWorkbook, immediate = false, toastMsg?: string) => {
      setIsDirty(true);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const runSave = async () => {
        const ok = await onSaveWorkbook(nextWb, toastMsg);
        if (ok) {
          setIsDirty(false);
        }
      };
      if (immediate) {
        void runSave();
      } else {
        saveTimerRef.current = setTimeout(() => {
          void runSave();
        }, 700);
      }
    },
    [onSaveWorkbook]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const commitWorkbookChange = useCallback(
    (
      updater: (prev: MatrixSheetWorkbook) => MatrixSheetWorkbook,
      options?: { immediate?: boolean; toastMsg?: string; skipUndo?: boolean }
    ) => {
      setWb((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (!options?.skipUndo) {
          setUndoStack((u) => [...u.slice(-(MAX_UNDO_HISTORY - 1)), prev]);
          setRedoStack([]);
        }
        schedulePersist(next, Boolean(options?.immediate), options?.toastMsg);
        return next;
      });
    },
    [schedulePersist]
  );

  const updateActiveSheet = useCallback(
    (
      updater: (sheet: MatrixSheetTab) => MatrixSheetTab,
      options?: { immediate?: boolean; toastMsg?: string }
    ) => {
      commitWorkbookChange(
        (prev) => ({
          ...prev,
          sheets: prev.sheets.map((s) =>
            s.id === prev.activeSheetId ? updater(s) : s
          ),
        }),
        options
      );
    },
    [commitWorkbookChange]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const previous = prevUndo[prevUndo.length - 1];
      setRedoStack((r) => [...r.slice(-(MAX_UNDO_HISTORY - 1)), latestWbRef.current]);
      setWb(previous);
      schedulePersist(previous, false);
      return prevUndo.slice(0, -1);
    });
  }, [schedulePersist]);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setUndoStack((u) => [...u.slice(-(MAX_UNDO_HISTORY - 1)), latestWbRef.current]);
      setWb(next);
      schedulePersist(next, false);
      return prevRedo.slice(0, -1);
    });
  }, [schedulePersist]);

  // Hoàn tất sửa ô đang gõ
  const commitInlineEdit = useCallback(
    (moveDir?: "down" | "right" | "left") => {
      if (!editingCell) return;
      const { r, c } = editingCell;
      const curVal = activeSheet.cells[cellKey(r, c)]?.v || "";
      if (editDraft !== curVal) {
        updateActiveSheet((sheet) => setCellValue(sheet, r, c, editDraft));
      }
      setEditingCell(null);
      if (moveDir === "down") {
        const m = anchorMap.get(cellKey(r, c));
        const nextR = Math.min(activeSheet.rows - 1, r + (m?.rs ?? 1));
        setAnchorCell({ r: nextR, c });
        setSelection({ r1: nextR, c1: c, r2: nextR, c2: c });
      } else if (moveDir === "right") {
        const m = anchorMap.get(cellKey(r, c));
        const nextC = Math.min(activeSheet.cols - 1, c + (m?.cs ?? 1));
        setAnchorCell({ r, c: nextC });
        setSelection({ r1: r, c1: nextC, r2: r, c2: nextC });
      } else if (moveDir === "left") {
        const nextC = Math.max(0, c - 1);
        setAnchorCell({ r, c: nextC });
        setSelection({ r1: r, c1: nextC, r2: r, c2: nextC });
      }
    },
    [editingCell, editDraft, activeSheet, anchorMap, updateActiveSheet]
  );

  const startEditingCell = useCallback(
    (r: number, c: number, initialValue?: string) => {
      const cov = coveredMap.get(cellKey(r, c));
      const targetR = cov ? cov.r : r;
      const targetC = cov ? cov.c : c;
      const existing = activeSheet.cells[cellKey(targetR, targetC)]?.v || "";
      setAnchorCell({ r: targetR, c: targetC });
      const m = anchorMap.get(cellKey(targetR, targetC));
      setSelection({
        r1: targetR,
        c1: targetC,
        r2: targetR + (m?.rs ?? 1) - 1,
        c2: targetC + (m?.cs ?? 1) - 1,
      });
      setEditingCell({ r: targetR, c: targetC });
      setEditDraft(initialValue !== undefined ? initialValue : existing);
      setOpenMenu(null);
      setContextMenu(null);
      requestAnimationFrame(() => {
        const ta = cellTextareaRef.current;
        if (ta) {
          ta.focus();
          const len = ta.value.length;
          ta.setSelectionRange(len, len);
        }
      });
    },
    [activeSheet.cells, anchorMap, coveredMap]
  );

  // Đóng popover / context menu khi click ra ngoài
  useEffect(() => {
    const onGlobalPointerUp = () => setIsDraggingSelection(false);
    const onGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest("[data-sheet-popover]")) {
        setOpenMenu(null);
      }
      if (target && !target.closest("[data-sheet-context]")) {
        setContextMenu(null);
      }
    };
    window.addEventListener("mouseup", onGlobalPointerUp);
    window.addEventListener("mousedown", onGlobalClick);
    return () => {
      window.removeEventListener("mouseup", onGlobalPointerUp);
      window.removeEventListener("mousedown", onGlobalClick);
    };
  }, []);

  // Kéo chỉnh độ rộng cột
  const handleStartColResize = (e: React.MouseEvent, colIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = activeSheet.colWidths?.[colIdx] ?? DEFAULT_COL_WIDTH;

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      const nextWidth = Math.max(80, Math.min(600, Math.round(startWidth + delta)));
      setWb((prev) => ({
        ...prev,
        sheets: prev.sheets.map((s) => {
          if (s.id !== prev.activeSheetId) return s;
          const widths = Array.from(
            { length: s.cols },
            (_, i) => s.colWidths?.[i] ?? DEFAULT_COL_WIDTH
          );
          widths[colIdx] = nextWidth;
          return { ...s, colWidths: widths };
        }),
      }));
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      schedulePersist(latestWbRef.current, false);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Style helpers
  const applyRangeStyle = useCallback(
    (patch: Partial<MatrixSheetCellStyle>, resetAll = false) => {
      updateActiveSheet((sheet) =>
        applyStyleToRange(sheet, normSelection, patch, { resetAll })
      );
    },
    [normSelection, updateActiveSheet]
  );

  const handleToggleMerge = useCallback(() => {
    if (hasMergedInSelection) {
      updateActiveSheet(
        (sheet) => unmergeRange(sheet, normSelection),
        { toastMsg: "Đã bỏ gộp ô." }
      );
    } else if (canMergeSelection) {
      let mergedBounds = normSelection;
      updateActiveSheet(
        (sheet) => {
          const res = mergeRange(sheet, normSelection);
          mergedBounds = res.mergedRange;
          return res.sheet;
        },
        { toastMsg: "Đã gộp các ô đang chọn." }
      );
      setAnchorCell({ r: mergedBounds.r1, c: mergedBounds.c1 });
      setSelection(mergedBounds);
    }
  }, [hasMergedInSelection, canMergeSelection, normSelection, updateActiveSheet]);

  const handleInsertRow = (position: "above" | "below") => {
    if (activeSheet.rows >= SHEET_MAX_ROWS) {
      showToast(`Tối đa ${SHEET_MAX_ROWS} dòng mỗi trang tính.`, "error");
      return;
    }
    const targetIdx =
      position === "above" ? normSelection.r1 : normSelection.r2 + 1;
    updateActiveSheet((sheet) => insertRowAt(sheet, targetIdx));
    setAnchorCell({ r: targetIdx, c: normSelection.c1 });
    setSelection({
      r1: targetIdx,
      c1: normSelection.c1,
      r2: targetIdx,
      c2: normSelection.c1,
    });
    setOpenMenu(null);
    setContextMenu(null);
  };

  const handleDeleteSelectedRows = () => {
    const count = normSelection.r2 - normSelection.r1 + 1;
    if (activeSheet.rows - count < 1) {
      showToast("Cần giữ lại ít nhất 1 dòng trong bảng.", "error");
      return;
    }
    updateActiveSheet((sheet) => {
      let next = sheet;
      for (let i = 0; i < count; i++) {
        next = deleteRowAt(next, normSelection.r1);
      }
      return next;
    });
    const nextR = Math.max(0, Math.min(activeSheet.rows - count - 1, normSelection.r1));
    setAnchorCell({ r: nextR, c: normSelection.c1 });
    setSelection({ r1: nextR, c1: normSelection.c1, r2: nextR, c2: normSelection.c1 });
    setOpenMenu(null);
    setContextMenu(null);
  };

  const handleInsertCol = (position: "left" | "right") => {
    if (activeSheet.cols >= SHEET_MAX_COLS) {
      showToast(`Tối đa ${SHEET_MAX_COLS} cột mỗi trang tính.`, "error");
      return;
    }
    const targetIdx =
      position === "left" ? normSelection.c1 : normSelection.c2 + 1;
    updateActiveSheet((sheet) => insertColAt(sheet, targetIdx));
    setAnchorCell({ r: normSelection.r1, c: targetIdx });
    setSelection({
      r1: normSelection.r1,
      c1: targetIdx,
      r2: normSelection.r1,
      c2: targetIdx,
    });
    setOpenMenu(null);
    setContextMenu(null);
  };

  const handleDeleteSelectedCols = () => {
    const count = normSelection.c2 - normSelection.c1 + 1;
    if (activeSheet.cols - count < 1) {
      showToast("Cần giữ lại ít nhất 1 cột trong bảng.", "error");
      return;
    }
    updateActiveSheet((sheet) => {
      let next = sheet;
      for (let i = 0; i < count; i++) {
        next = deleteColAt(next, normSelection.c1);
      }
      return next;
    });
    const nextC = Math.max(0, Math.min(activeSheet.cols - count - 1, normSelection.c1));
    setAnchorCell({ r: normSelection.r1, c: nextC });
    setSelection({ r1: normSelection.r1, c1: nextC, r2: normSelection.r1, c2: nextC });
    setOpenMenu(null);
    setContextMenu(null);
  };

  const handleScheduleFromCell = (r: number, c: number) => {
    const text = (activeSheet.cells[cellKey(r, c)]?.v || "").trim();
    if (!text) {
      showToast("Ô này đang trống — hãy nhập nội dung ý tưởng trước khi lên lịch.", "info");
      return;
    }
    const ideaId = `sheet-${activeSheet.id}-${r}-${c}`;
    const existing = linkedTaskByIdeaId.get(ideaId);
    if (existing && onOpenExistingPost) {
      onOpenExistingPost(existing);
      return;
    }
    if (!onCreatePostFromCell) return;

    // Lấy tiêu đề cột từ dòng 1 hoặc dòng 0 của đúng cột c làm Topic gợi ý
    const colHeaderRow1 = (activeSheet.cells[cellKey(1, c)]?.v || "").trim();
    const colHeaderRow0 = (activeSheet.cells[cellKey(0, c)]?.v || "").trim();
    const topic = colHeaderRow1 || colHeaderRow0 || activeSheet.name;
    const cleanTitle = text.replace(/^[\-\*\•]\s*/, "").split("\n")[0].trim();

    onCreatePostFromCell({
      title: cleanTitle.slice(0, 180),
      topic: topic.slice(0, 120),
      matrixIdeaId: ideaId,
    });
    setContextMenu(null);
  };

  // Multi-sheet tabs
  const handleAddSheetFromTemplate = (template: MatrixSheetTemplateKey) => {
    if (wb.sheets.length >= 12) {
      showToast("Tối đa 12 trang tính trong 1 dự án.", "error");
      return;
    }
    const baseMeta = TEMPLATE_OPTIONS.find((t) => t.key === template);
    const defaultName =
      template === "BRAND_CONTENT"
        ? `Brand Content ${wb.sheets.length + 1}`
        : template === "GROUP_SEEDING"
          ? `Seeding ${wb.sheets.length + 1}`
          : template === "VIDEO_REELS"
            ? `Video ${wb.sheets.length + 1}`
            : `Bảng ${wb.sheets.length + 1}`;
    const created = createTemplateSheet(template, undefined, defaultName);
    commitWorkbookChange(
      (prev) => ({
        activeSheetId: created.id,
        sheets: [...prev.sheets, created],
      }),
      {
        immediate: true,
        toastMsg: `Đã tạo trang "${created.name}" (${baseMeta?.title || "Mẫu"}).`,
      }
    );
    setAnchorCell({ r: 0, c: 0 });
    setSelection({ r1: 0, c1: 0, r2: 0, c2: 0 });
    setEditingCell(null);
    setOpenMenu(null);
  };

  const handleRenameSheet = (sheetId: string) => {
    const cleaned = renameDraft.trim().slice(0, 48);
    if (!cleaned) {
      setRenamingSheetId(null);
      return;
    }
    commitWorkbookChange((prev) => ({
      ...prev,
      sheets: prev.sheets.map((s) =>
        s.id === sheetId ? { ...s, name: cleaned } : s
      ),
    }));
    setRenamingSheetId(null);
  };

  const handleDeleteSheet = (sheetId: string) => {
    if (wb.sheets.length <= 1) {
      showToast("Cần giữ ít nhất 1 trang tính trong Matrix Content.", "error");
      return;
    }
    const target = wb.sheets.find((s) => s.id === sheetId);
    const hasContent =
      target && Object.values(target.cells).some((c) => Boolean(c.v?.trim()));
    if (
      hasContent &&
      !window.confirm(`Xóa trang tính "${target?.name}"? Toàn bộ nội dung trong trang này sẽ bị xóa.`)
    ) {
      return;
    }
    commitWorkbookChange(
      (prev) => {
        const remaining = prev.sheets.filter((s) => s.id !== sheetId);
        const nextActive =
          prev.activeSheetId === sheetId ? remaining[0].id : prev.activeSheetId;
        return { activeSheetId: nextActive, sheets: remaining };
      },
      { immediate: true, toastMsg: `Đã xóa trang "${target?.name || ""}".` }
    );
    setAnchorCell({ r: 0, c: 0 });
    setSelection({ r1: 0, c1: 0, r2: 0, c2: 0 });
  };

  // Phím tắt trên lưới (Arrow, Tab, Enter, Delete, Ctrl+Z/Y, Ctrl+B/I, Ctrl+C/V)
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingCell) return;
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;

    const isMod = e.ctrlKey || e.metaKey;

    if (isMod && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
      return;
    }
    if (
      (isMod && e.key.toLowerCase() === "y") ||
      (isMod && e.shiftKey && e.key.toLowerCase() === "z")
    ) {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (isMod && e.key.toLowerCase() === "b") {
      e.preventDefault();
      applyRangeStyle({ bold: !activeStyle.bold });
      return;
    }
    if (isMod && e.key.toLowerCase() === "i") {
      e.preventDefault();
      applyRangeStyle({ italic: !activeStyle.italic });
      return;
    }
    if (isMod && e.key.toLowerCase() === "u") {
      e.preventDefault();
      applyRangeStyle({ underline: !activeStyle.underline });
      return;
    }
    if (isMod && e.key.toLowerCase() === "c") {
      const tsv = copyRangeAsTsv(activeSheet, normSelection);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(tsv);
      }
      return;
    }

    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      updateActiveSheet((sheet) => clearRangeValues(sheet, normSelection));
      return;
    }

    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      startEditingCell(activeCellCoords.r, activeCellCoords.c);
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const dir = e.shiftKey ? -1 : 1;
      const m = anchorMap.get(cellKey(activeCellCoords.r, activeCellCoords.c));
      const step = dir > 0 ? m?.cs ?? 1 : -1;
      const nextC = Math.max(
        0,
        Math.min(activeSheet.cols - 1, activeCellCoords.c + step)
      );
      setAnchorCell({ r: activeCellCoords.r, c: nextC });
      setSelection({
        r1: activeCellCoords.r,
        c1: nextC,
        r2: activeCellCoords.r,
        c2: nextC,
      });
      return;
    }

    if (
      e.key === "ArrowUp" ||
      e.key === "ArrowDown" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight"
    ) {
      e.preventDefault();
      const m = anchorMap.get(cellKey(activeCellCoords.r, activeCellCoords.c));
      let nextR = activeCellCoords.r;
      let nextC = activeCellCoords.c;
      if (e.key === "ArrowUp") nextR = Math.max(0, nextR - 1);
      if (e.key === "ArrowDown") {
        nextR = Math.min(activeSheet.rows - 1, nextR + (m?.rs ?? 1));
      }
      if (e.key === "ArrowLeft") nextC = Math.max(0, nextC - 1);
      if (e.key === "ArrowRight") {
        nextC = Math.min(activeSheet.cols - 1, nextC + (m?.cs ?? 1));
      }
      if (e.shiftKey) {
        setSelection((prev) => ({ ...prev, r2: nextR, c2: nextC }));
      } else {
        setAnchorCell({ r: nextR, c: nextC });
        setSelection({ r1: nextR, c1: nextC, r2: nextR, c2: nextC });
      }
      return;
    }

    // Bắt đầu gõ trực tiếp vào ô đang chọn (như Google Sheets)
    if (!isMod && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      startEditingCell(activeCellCoords.r, activeCellCoords.c, e.key);
    }
  };

  // Dán trực tiếp từ Google Sheets / Excel (Ctrl+V)
  const handleGridPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editingCell) return;
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea") return;

    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    let pastedRange = normSelection;
    updateActiveSheet(
      (sheet) => {
        const res = pasteTsvIntoSheet(
          sheet,
          activeCellCoords.r,
          activeCellCoords.c,
          text
        );
        pastedRange = res.pastedRange;
        return res.sheet;
      },
      { toastMsg: "Đã dán dữ liệu vào bảng!" }
    );
    setSelection(pastedRange);
  };

  const isCellInSelection = (r: number, c: number, rs = 1, cs = 1) => {
    const mr2 = r + rs - 1;
    const mc2 = c + cs - 1;
    return !(
      mr2 < normSelection.r1 ||
      r > normSelection.r2 ||
      mc2 < normSelection.c1 ||
      c > normSelection.c2
    );
  };

  const handleCellMouseDown = (
    e: React.MouseEvent,
    r: number,
    c: number,
    rs = 1,
    cs = 1
  ) => {
    if (e.button === 2) {
      // Chuột phải: giữ vùng chọn nếu click vào trong vùng đang chọn
      if (!isCellInSelection(r, c, rs, cs)) {
        setAnchorCell({ r, c });
        setSelection({ r1: r, c1: c, r2: r + rs - 1, c2: c + cs - 1 });
      }
      return;
    }
    if (editingCell && (editingCell.r !== r || editingCell.c !== c)) {
      commitInlineEdit();
    }
    containerRef.current?.focus();
    setContextMenu(null);
    if (e.shiftKey) {
      setSelection({
        r1: anchorCell.r,
        c1: anchorCell.c,
        r2: r + rs - 1,
        c2: c + cs - 1,
      });
    } else {
      setAnchorCell({ r, c });
      setSelection({ r1: r, c1: c, r2: r + rs - 1, c2: c + cs - 1 });
      setIsDraggingSelection(true);
    }
  };

  const handleCellMouseEnter = (r: number, c: number, rs = 1, cs = 1) => {
    if (!isDraggingSelection) return;
    setSelection({
      r1: anchorCell.r,
      c1: anchorCell.c,
      r2: r + rs - 1,
      c2: c + cs - 1,
    });
  };

  const handleCellContextMenu = (
    e: React.MouseEvent,
    r: number,
    c: number,
    rs = 1,
    cs = 1
  ) => {
    e.preventDefault();
    if (!isCellInSelection(r, c, rs, cs)) {
      setAnchorCell({ r, c });
      setSelection({ r1: r, c1: c, r2: r + rs - 1, c2: c + cs - 1 });
    }
    const maxX = typeof window !== "undefined" ? window.innerWidth - 230 : e.clientX;
    const maxY = typeof window !== "undefined" ? window.innerHeight - 340 : e.clientY;
    setContextMenu({
      x: Math.max(12, Math.min(e.clientX, maxX)),
      y: Math.max(12, Math.min(e.clientY, maxY)),
      r,
      c,
    });
  };

  const filledCellsCount = useMemo(
    () =>
      Object.values(activeSheet.cells).filter((c) => Boolean(c.v?.trim())).length,
    [activeSheet.cells]
  );

  const shellClass = isFullscreen
    ? "fixed inset-3 z-50 flex flex-col bg-white rounded-2xl border-2 border-emerald-600/40 shadow-2xl overflow-hidden"
    : "flex flex-col bg-white rounded-2xl border-2 border-emerald-700/25 shadow-sm overflow-hidden";

  return (
    <>
      {isFullscreen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-[1px]"
          onClick={() => setIsFullscreen(false)}
        />
      )}

      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        onPaste={handleGridPaste}
        className={`${shellClass} focus:outline-none`}
      >
        {/* 1. THANH CÔNG CỤ SHEET (GỌN 1 HÀNG GIỐNG GOOGLE SHEETS) */}
        <div className="flex flex-wrap items-center gap-1 px-2.5 py-2 bg-slate-50 border-b border-slate-200 text-xs select-none">
          {/* Undo / Redo */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Hoàn tác (Ctrl+Z)"
              className="p-1.5 rounded-lg hover:bg-slate-200/70 disabled:opacity-35 text-slate-700 cursor-pointer disabled:cursor-not-allowed"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Làm lại (Ctrl+Y)"
              className="p-1.5 rounded-lg hover:bg-slate-200/70 disabled:opacity-35 text-slate-700 cursor-pointer disabled:cursor-not-allowed"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Cỡ chữ & Kiểu chữ */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
            <div className="relative" data-sheet-popover>
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "SIZE" ? null : "SIZE")}
                title="Cỡ chữ"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-200/70 text-slate-700 font-bold cursor-pointer"
              >
                <span>{activeStyle.fontSize || 12}</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>
              {openMenu === "SIZE" && (
                <div className="absolute left-0 top-full mt-1 z-30 w-20 rounded-xl border border-slate-200 bg-white shadow-lg p-1">
                  {SHEET_FONT_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        applyRangeStyle({ fontSize: sz });
                        setOpenMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                        (activeStyle.fontSize || 12) === sz
                          ? "bg-blue-50 text-blue-700 font-bold"
                          : "hover:bg-slate-100 text-slate-700"
                      }`}
                    >
                      {sz}px
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => applyRangeStyle({ bold: !activeStyle.bold })}
              title="In đậm (Ctrl+B)"
              className={`p-1.5 rounded-lg cursor-pointer ${
                activeStyle.bold
                  ? "bg-blue-100 text-blue-800"
                  : "hover:bg-slate-200/70 text-slate-700"
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyRangeStyle({ italic: !activeStyle.italic })}
              title="In nghiêng (Ctrl+I)"
              className={`p-1.5 rounded-lg cursor-pointer ${
                activeStyle.italic
                  ? "bg-blue-100 text-blue-800"
                  : "hover:bg-slate-200/70 text-slate-700"
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                applyRangeStyle({ underline: !activeStyle.underline })
              }
              title="Gạch chân (Ctrl+U)"
              className={`p-1.5 rounded-lg cursor-pointer ${
                activeStyle.underline
                  ? "bg-blue-100 text-blue-800"
                  : "hover:bg-slate-200/70 text-slate-700"
              }`}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyRangeStyle({ strike: !activeStyle.strike })}
              title="Gạch ngang"
              className={`p-1.5 rounded-lg cursor-pointer ${
                activeStyle.strike
                  ? "bg-blue-100 text-blue-800"
                  : "hover:bg-slate-200/70 text-slate-700"
              }`}
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Màu chữ & Màu nền ô */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
            {/* Màu chữ */}
            <div className="relative" data-sheet-popover>
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "FG" ? null : "FG")}
                title="Đổi màu chữ"
                className="flex flex-col items-center justify-center px-1.5 py-1 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
              >
                <Type className="w-3.5 h-3.5" />
                <span
                  className="w-4 h-1 rounded-full mt-0.5 border border-slate-300/60"
                  style={{ backgroundColor: activeStyle.fg || "#0f172a" }}
                />
              </button>
              {openMenu === "FG" && (
                <div className="absolute left-0 top-full mt-1 z-30 w-56 rounded-xl border border-slate-200 bg-white shadow-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">
                      Màu chữ
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        applyRangeStyle({ fg: "#0f172a" });
                        setOpenMenu(null);
                      }}
                      className="text-[10px] font-semibold text-slate-500 hover:text-blue-600 cursor-pointer"
                    >
                      Mặc định
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {SHEET_TEXT_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => {
                          applyRangeStyle({ fg: c.hex });
                          setOpenMenu(null);
                        }}
                        className="w-6 h-6 rounded-md border border-slate-300 hover:scale-110 transition cursor-pointer flex items-center justify-center"
                        style={{ backgroundColor: c.hex }}
                      >
                        {(activeStyle.fg || "#0f172a") === c.hex && (
                          <Check
                            className={`w-3 h-3 ${
                              c.hex === "#ffffff" || c.hex === "#fef08a"
                                ? "text-slate-900"
                                : "text-white"
                            }`}
                          />
                        )}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px] text-slate-600 cursor-pointer">
                    <span>Chọn màu tùy chỉnh:</span>
                    <input
                      type="color"
                      value={activeStyle.fg || "#0f172a"}
                      onChange={(e) => applyRangeStyle({ fg: e.target.value })}
                      className="w-7 h-6 rounded border border-slate-200 cursor-pointer bg-transparent"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Màu ô */}
            <div className="relative" data-sheet-popover>
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "BG" ? null : "BG")}
                title="Đổi màu nền ô"
                className="flex flex-col items-center justify-center px-1.5 py-1 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
              >
                <PaintBucket className="w-3.5 h-3.5" />
                <span
                  className="w-4 h-1 rounded-full mt-0.5 border border-slate-300"
                  style={{ backgroundColor: activeStyle.bg || "#ffffff" }}
                />
              </button>
              {openMenu === "BG" && (
                <div className="absolute left-0 top-full mt-1 z-30 w-60 rounded-xl border border-slate-200 bg-white shadow-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">
                      Màu nền ô
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        applyRangeStyle({ bg: "#ffffff" });
                        setOpenMenu(null);
                      }}
                      className="text-[10px] font-semibold text-slate-500 hover:text-blue-600 cursor-pointer"
                    >
                      Xóa màu
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {SHEET_BG_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => {
                          applyRangeStyle({ bg: c.hex });
                          setOpenMenu(null);
                        }}
                        className="w-6 h-6 rounded-md border border-slate-300/80 hover:scale-110 transition cursor-pointer flex items-center justify-center"
                        style={{ backgroundColor: c.hex }}
                      >
                        {(activeStyle.bg || "#ffffff") === c.hex && (
                          <Check className="w-3 h-3 text-slate-700 drop-shadow" />
                        )}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px] text-slate-600 cursor-pointer">
                    <span>Chọn màu tùy chỉnh:</span>
                    <input
                      type="color"
                      value={activeStyle.bg || "#ffffff"}
                      onChange={(e) => applyRangeStyle({ bg: e.target.value })}
                      className="w-7 h-6 rounded border border-slate-200 cursor-pointer bg-transparent"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Căn lề ngang / dọc / xuống dòng */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
            {(
              [
                { v: "left", icon: AlignLeft, label: "Căn trái" },
                { v: "center", icon: AlignCenter, label: "Căn giữa" },
                { v: "right", icon: AlignRight, label: "Căn phải" },
              ] as Array<{
                v: SheetTextAlign;
                icon: typeof AlignLeft;
                label: string;
              }>
            ).map(({ v, icon: Icon, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => applyRangeStyle({ align: v })}
                title={label}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  (activeStyle.align || "left") === v
                    ? "bg-blue-100 text-blue-800"
                    : "hover:bg-slate-200/70 text-slate-700"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}

            {(
              [
                { v: "top", icon: ArrowUpToLine, label: "Căn trên" },
                { v: "bottom", icon: ArrowDownToLine, label: "Căn dưới" },
              ] as Array<{
                v: SheetVerticalAlign;
                icon: typeof ArrowUpToLine;
                label: string;
              }>
            ).map(({ v, icon: Icon, label }) => {
              const isActive = (activeStyle.vAlign || "middle") === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() =>
                    applyRangeStyle({ vAlign: isActive ? "middle" : v })
                  }
                  title={`${label} (bấm lại để căn giữa dọc)`}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    isActive
                      ? "bg-blue-100 text-blue-800"
                      : "hover:bg-slate-200/70 text-slate-700"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                applyRangeStyle({
                  wrap: activeStyle.wrap === false ? true : false,
                })
              }
              title="Tự động xuống dòng trong ô"
              className={`p-1.5 rounded-lg cursor-pointer ${
                activeStyle.wrap !== false
                  ? "bg-blue-100 text-blue-800"
                  : "hover:bg-slate-200/70 text-slate-700"
              }`}
            >
              <WrapText className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Gộp ô / Bỏ gộp & Dòng / Cột */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-slate-200">
            <button
              type="button"
              disabled={!canMergeSelection && !hasMergedInSelection}
              onClick={handleToggleMerge}
              title={
                hasMergedInSelection
                  ? "Bỏ gộp ô đang chọn"
                  : "Gộp các ô đang chọn (kéo chọn từ 2 ô trở lên)"
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                hasMergedInSelection
                  ? "bg-amber-100 text-amber-900 hover:bg-amber-200"
                  : canMergeSelection
                    ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
                    : "hover:bg-slate-200/70 text-slate-700"
              }`}
            >
              {hasMergedInSelection ? (
                <>
                  <TableCellsSplit className="w-3.5 h-3.5" />
                  <span>Bỏ gộp</span>
                </>
              ) : (
                <>
                  <TableCellsMerge className="w-3.5 h-3.5" />
                  <span>Gộp ô</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleInsertRow("below")}
              title="Thêm 1 dòng bên dưới ô đang chọn"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-200/70 text-slate-700 font-semibold cursor-pointer"
            >
              <Rows3 className="w-3.5 h-3.5 text-emerald-700" />
              <span>+ Dòng</span>
            </button>

            <button
              type="button"
              onClick={() => handleInsertCol("right")}
              title="Thêm 1 cột bên phải ô đang chọn"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-200/70 text-slate-700 font-semibold cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5 text-sky-700" />
              <span>+ Cột</span>
            </button>

            <div className="relative" data-sheet-popover>
              <button
                type="button"
                onClick={() =>
                  setOpenMenu(openMenu === "ROW_COL" ? null : "ROW_COL")
                }
                title="Thêm/Xóa dòng & cột nâng cao"
                className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {openMenu === "ROW_COL" && (
                <div className="absolute left-0 top-full mt-1 z-30 w-48 rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 text-xs space-y-0.5">
                  <button
                    type="button"
                    onClick={() => handleInsertRow("above")}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    + Chèn 1 dòng ở trên
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertRow("below")}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    + Chèn 1 dòng ở dưới
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelectedRows}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                  >
                    Xóa dòng đang chọn
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => handleInsertCol("left")}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    + Chèn 1 cột bên trái
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertCol("right")}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    + Chèn 1 cột bên phải
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelectedCols}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                  >
                    Xóa cột đang chọn
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => applyRangeStyle({}, true)}
              title="Xóa toàn bộ màu & định dạng của ô đang chọn"
              className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mẫu bảng + Lên lịch + Toàn màn hình + Lưu */}
          <div className="flex items-center gap-1.5 ml-auto">
            {onCreatePostFromCell && (
              <button
                type="button"
                disabled={!activeCellValue.trim()}
                onClick={() =>
                  handleScheduleFromCell(activeCellCoords.r, activeCellCoords.c)
                }
                title="Đẩy ý tưởng ở ô đang chọn thẳng sang Lịch Đăng Bài"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  activeLinkedTask
                    ? "bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                    : "bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
                }`}
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>
                  {activeLinkedTask ? activeLinkedTask.code : "Lên lịch"}
                </span>
              </button>
            )}

            <div className="relative" data-sheet-popover>
              <button
                type="button"
                onClick={() =>
                  setOpenMenu(openMenu === "TEMPLATE" ? null : "TEMPLATE")
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 cursor-pointer"
              >
                <LayoutTemplate className="w-3.5 h-3.5 text-emerald-700" />
                <span>Mẫu bảng</span>
              </button>
              {openMenu === "TEMPLATE" && (
                <div className="absolute right-0 top-full mt-1 z-30 w-72 rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Thêm trang tính mới từ mẫu
                  </div>
                  {TEMPLATE_OPTIONS.map((tpl) => (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => handleAddSheetFromTemplate(tpl.key)}
                      className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-emerald-50 transition cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-800">
                        {tpl.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tpl.desc}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              title={isFullscreen ? "Thu gọn" : "Mở rộng toàn màn hình"}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => schedulePersist(latestWbRef.current, true, "Đã lưu bảng Matrix Content!")}
              disabled={saving}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold text-[11px] cursor-pointer ${
                isDirty
                  ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {saving ? (
                <span>Đang lưu...</span>
              ) : isDirty ? (
                <>
                  <Save className="w-3 h-3" />
                  <span>Lưu ngay</span>
                </>
              ) : (
                <>
                  <Check className="w-3 h-3" />
                  <span>Đã lưu</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 2. THANH ĐỊA CHỈ Ô & NHẬP NỘI DUNG NHANH (FORMULA BAR) */}
        <div className="flex items-center gap-2 px-2.5 py-1.5 bg-white border-b border-slate-200 text-xs">
          <div className="shrink-0 min-w-[54px] text-center rounded-md bg-slate-100 border border-slate-200 px-2 py-1 font-mono text-[11px] font-bold text-slate-700">
            {formatRangeLabel(normSelection)}
          </div>
          <input
            type="text"
            value={
              editingCell &&
              editingCell.r === activeCellCoords.r &&
              editingCell.c === activeCellCoords.c
                ? editDraft
                : activeCellValue
            }
            onChange={(e) => {
              const val = e.target.value;
              if (
                editingCell &&
                editingCell.r === activeCellCoords.r &&
                editingCell.c === activeCellCoords.c
              ) {
                setEditDraft(val);
              } else {
                updateActiveSheet((sheet) =>
                  setCellValue(sheet, activeCellCoords.r, activeCellCoords.c, val)
                );
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isImeComposingKeyEvent(e)) {
                e.preventDefault();
                if (editingCell) commitInlineEdit("down");
                containerRef.current?.focus();
              }
            }}
            placeholder="Nhập nội dung ô đang chọn (hoặc nhấp đúp trực tiếp vào ô • Ctrl+V dán thẳng từ Google Sheets / Excel)..."
            className="flex-1 bg-transparent px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-blue-50/40 rounded"
          />
          <span className="hidden md:inline text-[11px] text-slate-400 shrink-0">
            {activeSheet.rows} dòng × {activeSheet.cols} cột • {filledCellsCount} ô có chữ
          </span>
        </div>

        {/* 3. LƯỚI BẢNG TÍNH TƯƠNG TÁC */}
        <div
          className={`overflow-auto bg-slate-100/60 ${
            isFullscreen ? "flex-1" : "max-h-[68vh]"
          }`}
        >
          <table className="border-collapse table-fixed bg-white">
            <colgroup>
              <col style={{ width: 42 }} />
              {Array.from({ length: activeSheet.cols }, (_, c) => (
                <col
                  key={c}
                  style={{
                    width: activeSheet.colWidths?.[c] ?? DEFAULT_COL_WIDTH,
                  }}
                />
              ))}
              <col style={{ width: 38 }} />
            </colgroup>

            <thead className="sticky top-0 z-20">
              <tr>
                {/* Góc trái trên: chọn toàn bảng */}
                <th
                  onClick={() => {
                    setAnchorCell({ r: 0, c: 0 });
                    setSelection({
                      r1: 0,
                      c1: 0,
                      r2: activeSheet.rows - 1,
                      c2: activeSheet.cols - 1,
                    });
                  }}
                  title="Chọn toàn bộ bảng"
                  className="sticky left-0 z-30 bg-slate-100 hover:bg-slate-200 border-b border-r border-slate-300 h-7 text-[10px] font-bold text-slate-400 cursor-pointer select-none"
                >
                  ↖
                </th>

                {Array.from({ length: activeSheet.cols }, (_, c) => {
                  const colSelected =
                    normSelection.c1 <= c && normSelection.c2 >= c;
                  return (
                    <th
                      key={c}
                      onClick={(e) => {
                        if (editingCell) commitInlineEdit();
                        if (e.shiftKey) {
                          setSelection({
                            r1: 0,
                            c1: anchorCell.c,
                            r2: activeSheet.rows - 1,
                            c2: c,
                          });
                        } else {
                          setAnchorCell({ r: 0, c });
                          setSelection({
                            r1: 0,
                            c1: c,
                            r2: activeSheet.rows - 1,
                            c2: c,
                          });
                        }
                        containerRef.current?.focus();
                      }}
                      onContextMenu={(e) => {
                        setAnchorCell({ r: 0, c });
                        setSelection({
                          r1: 0,
                          c1: c,
                          r2: activeSheet.rows - 1,
                          c2: c,
                        });
                        handleCellContextMenu(e, 0, c);
                      }}
                      className={`relative border-b border-r border-slate-300 h-7 text-[11px] font-bold select-none cursor-pointer transition-colors ${
                        colSelected
                          ? "bg-blue-100 text-blue-800"
                          : "bg-slate-100 hover:bg-slate-200/80 text-slate-600"
                      }`}
                    >
                      <span>{colIndexToLetter(c)}</span>
                      {/* Thanh kéo giãn độ rộng cột */}
                      <div
                        onMouseDown={(e) => handleStartColResize(e, c)}
                        onClick={(e) => e.stopPropagation()}
                        title="Kéo để chỉnh độ rộng cột"
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-500/70"
                      />
                    </th>
                  );
                })}

                {/* Nút + nhanh thêm cột bên phải */}
                <th className="bg-slate-100 border-b border-slate-300 h-7 p-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeSheet.cols >= SHEET_MAX_COLS) {
                        showToast(`Tối đa ${SHEET_MAX_COLS} cột.`, "error");
                        return;
                      }
                      updateActiveSheet((sheet) =>
                        insertColAt(sheet, sheet.cols)
                      );
                    }}
                    title="Thêm nhanh 1 cột mới"
                    className="w-full h-full flex items-center justify-center hover:bg-emerald-100 text-slate-500 hover:text-emerald-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </th>
              </tr>
            </thead>

            <tbody>
              {Array.from({ length: activeSheet.rows }, (_, r) => {
                const rowSelected =
                  normSelection.r1 <= r && normSelection.r2 >= r;
                return (
                  <tr key={r}>
                    {/* Chỉ số dòng bên trái */}
                    <td
                      onClick={(e) => {
                        if (editingCell) commitInlineEdit();
                        if (e.shiftKey) {
                          setSelection({
                            r1: anchorCell.r,
                            c1: 0,
                            r2: r,
                            c2: activeSheet.cols - 1,
                          });
                        } else {
                          setAnchorCell({ r, c: 0 });
                          setSelection({
                            r1: r,
                            c1: 0,
                            r2: r,
                            c2: activeSheet.cols - 1,
                          });
                        }
                        containerRef.current?.focus();
                      }}
                      onContextMenu={(e) => {
                        setAnchorCell({ r, c: 0 });
                        setSelection({
                          r1: r,
                          c1: 0,
                          r2: r,
                          c2: activeSheet.cols - 1,
                        });
                        handleCellContextMenu(e, r, 0);
                      }}
                      className={`sticky left-0 z-10 border-b border-r border-slate-300 text-center text-[11px] font-bold select-none cursor-pointer transition-colors ${
                        rowSelected
                          ? "bg-blue-100 text-blue-800"
                          : "bg-slate-100 hover:bg-slate-200/80 text-slate-500"
                      }`}
                    >
                      {r + 1}
                    </td>

                    {Array.from({ length: activeSheet.cols }, (_, c) => {
                      const key = cellKey(r, c);
                      if (coveredMap.has(key)) return null;

                      const merge = anchorMap.get(key);
                      const rs = merge?.rs ?? 1;
                      const cs = merge?.cs ?? 1;
                      const cell = activeSheet.cells[key];
                      const style = cell?.s || {};
                      const value = cell?.v || "";

                      const isActive =
                        activeCellCoords.r === r && activeCellCoords.c === c;
                      const isSelected = isCellInSelection(r, c, rs, cs);
                      const isEditing =
                        editingCell?.r === r && editingCell?.c === c;

                      const cellIdeaId = `sheet-${activeSheet.id}-${r}-${c}`;
                      const linkedTask = linkedTaskByIdeaId.get(cellIdeaId);

                      const textDecoration = [
                        style.underline ? "underline" : "",
                        style.strike ? "line-through" : "",
                      ]
                        .filter(Boolean)
                        .join(" ");

                      return (
                        <td
                          key={key}
                          rowSpan={rs > 1 ? rs : undefined}
                          colSpan={cs > 1 ? cs : undefined}
                          onMouseDown={(e) => handleCellMouseDown(e, r, c, rs, cs)}
                          onMouseEnter={() => handleCellMouseEnter(r, c, rs, cs)}
                          onDoubleClick={() => startEditingCell(r, c)}
                          onContextMenu={(e) =>
                            handleCellContextMenu(e, r, c, rs, cs)
                          }
                          style={{
                            backgroundColor: style.bg || "#ffffff",
                            color: style.fg || "#0f172a",
                            fontSize: `${style.fontSize || 12}px`,
                            fontWeight: style.bold ? 700 : 400,
                            fontStyle: style.italic ? "italic" : "normal",
                            textDecoration: textDecoration || undefined,
                            textAlign: style.align || "left",
                            verticalAlign: style.vAlign || "middle",
                          }}
                          className={`relative border-b border-r border-slate-200/90 px-2.5 py-2 min-h-[36px] select-none transition-shadow ${
                            isActive
                              ? "ring-2 ring-inset ring-blue-600 z-10"
                              : isSelected
                                ? "ring-1 ring-inset ring-blue-400/90"
                                : ""
                          }`}
                        >
                          {/* Lớp phủ xanh nhạt khi bôi chọn nhiều ô (giữ nguyên màu nền gốc bên dưới) */}
                          {isSelected && !isEditing && (
                            <div className="pointer-events-none absolute inset-0 bg-blue-500/12" />
                          )}

                          {isEditing ? (
                            <textarea
                              ref={cellTextareaRef}
                              value={editDraft}
                              rows={Math.max(2, editDraft.split("\n").length)}
                              onChange={(e) => setEditDraft(e.target.value)}
                              onBlur={() => commitInlineEdit()}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  setEditingCell(null);
                                  containerRef.current?.focus();
                                } else if (
                                  e.key === "Enter" &&
                                  !e.shiftKey &&
                                  !e.altKey &&
                                  !isImeComposingKeyEvent(e)
                                ) {
                                  e.preventDefault();
                                  commitInlineEdit("down");
                                  containerRef.current?.focus();
                                } else if (e.key === "Tab") {
                                  e.preventDefault();
                                  commitInlineEdit(e.shiftKey ? "left" : "right");
                                  containerRef.current?.focus();
                                }
                              }}
                              style={{
                                color: style.fg || "#0f172a",
                                fontSize: `${style.fontSize || 12}px`,
                                fontWeight: style.bold ? 700 : 400,
                                fontStyle: style.italic ? "italic" : "normal",
                                textAlign: style.align || "left",
                              }}
                              className="relative z-20 w-full min-h-[24px] resize-none bg-transparent focus:outline-none leading-snug"
                            />
                          ) : (
                            <div
                              className={`relative leading-snug min-h-[20px] ${
                                style.wrap === false
                                  ? "whitespace-nowrap overflow-hidden text-ellipsis"
                                  : "whitespace-pre-wrap break-words"
                              }`}
                            >
                              {value}
                            </div>
                          )}

                          {linkedTask && !isEditing && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenExistingPost?.(linkedTask);
                              }}
                              title={`Đã lên lịch: ${linkedTask.code} — bấm để mở bài viết`}
                              className="mt-1 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] font-bold shadow-xs hover:bg-emerald-700 cursor-pointer"
                            >
                              <Check className="w-2.5 h-2.5" />
                              {linkedTask.code}
                            </button>
                          )}
                        </td>
                      );
                    })}

                    <td className="border-b border-slate-200 bg-slate-50/40" />
                  </tr>
                );
              })}

              {/* Hàng thêm nhanh dòng cuối bảng */}
              <tr>
                <td
                  colSpan={activeSheet.cols + 2}
                  className="bg-slate-50/80 border-b border-slate-200 p-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (activeSheet.rows >= SHEET_MAX_ROWS) {
                        showToast(`Tối đa ${SHEET_MAX_ROWS} dòng.`, "error");
                        return;
                      }
                      const newRowIdx = activeSheet.rows;
                      updateActiveSheet((sheet) =>
                        insertRowAt(sheet, sheet.rows)
                      );
                      setAnchorCell({ r: newRowIdx, c: 0 });
                      setSelection({
                        r1: newRowIdx,
                        c1: 0,
                        r2: newRowIdx,
                        c2: 0,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm dòng
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 4. THANH TRANG TÍNH (SHEET TABS GIỐNG GOOGLE SHEETS) */}
        <div className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100/90 border-t border-slate-200 overflow-x-auto select-none">
          <button
            type="button"
            onClick={() => handleAddSheetFromTemplate("BLANK")}
            title="Thêm trang tính trống mới"
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {wb.sheets.map((s) => {
            const isActiveTab = s.id === activeSheet.id;
            const isRenaming = renamingSheetId === s.id;
            return (
              <div
                key={s.id}
                onClick={() => {
                  if (s.id === activeSheet.id) return;
                  if (editingCell) commitInlineEdit();
                  setWb((prev) => ({ ...prev, activeSheetId: s.id }));
                  setAnchorCell({ r: 0, c: 0 });
                  setSelection({ r1: 0, c1: 0, r2: 0, c2: 0 });
                }}
                onDoubleClick={() => {
                  setRenamingSheetId(s.id);
                  setRenameDraft(s.name);
                }}
                title="Nhấp đúp để đổi tên trang tính"
                className={`group flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold cursor-pointer shrink-0 transition ${
                  isActiveTab
                    ? "bg-white text-emerald-800 shadow-xs border border-emerald-300/80"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {isRenaming ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => handleRenameSheet(s.id)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter" && !isImeComposingKeyEvent(e)) {
                        handleRenameSheet(s.id);
                      }
                      if (e.key === "Escape") setRenamingSheetId(null);
                    }}
                    className="w-28 rounded border border-emerald-400 bg-white px-1.5 py-0.5 text-xs text-slate-900 focus:outline-none"
                  />
                ) : (
                  <span>{s.name}</span>
                )}

                {wb.sheets.length > 1 && !isRenaming && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSheet(s.id);
                    }}
                    title="Xóa trang tính này"
                    className="p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <div className="ml-auto hidden lg:flex items-center gap-2 text-[10px] text-slate-400 shrink-0 pl-2">
            <span>Nhấp đúp ô để sửa • Kéo chọn nhiều ô để gộp/đổi màu • Chuột phải mở menu nhanh</span>
          </div>
        </div>
      </div>

      {/* 5. MENU CHUỘT PHẢI (CONTEXT MENU GIỐNG GOOGLE SHEETS) */}
      {contextMenu && (
        <div
          data-sheet-context
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-56 rounded-xl border border-slate-200 bg-white shadow-2xl p-1.5 text-xs space-y-0.5"
        >
          <button
            type="button"
            onClick={() => handleInsertRow("above")}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            + Chèn 1 dòng ở trên
          </button>
          <button
            type="button"
            onClick={() => handleInsertRow("below")}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            + Chèn 1 dòng ở dưới
          </button>
          <button
            type="button"
            onClick={() => handleInsertCol("left")}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            + Chèn 1 cột bên trái
          </button>
          <button
            type="button"
            onClick={() => handleInsertCol("right")}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            + Chèn 1 cột bên phải
          </button>

          <div className="my-1 border-t border-slate-100" />

          {(canMergeSelection || hasMergedInSelection) && (
            <button
              type="button"
              onClick={() => {
                handleToggleMerge();
                setContextMenu(null);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 text-emerald-800 font-semibold cursor-pointer flex items-center gap-1.5"
            >
              {hasMergedInSelection ? (
                <>
                  <TableCellsSplit className="w-3.5 h-3.5" />
                  Bỏ gộp ô
                </>
              ) : (
                <>
                  <TableCellsMerge className="w-3.5 h-3.5" />
                  Gộp các ô đang chọn
                </>
              )}
            </button>
          )}

          {onCreatePostFromCell &&
            Boolean(
              (activeSheet.cells[cellKey(contextMenu.r, contextMenu.c)]?.v || "")
                .trim()
            ) && (
              <button
                type="button"
                onClick={() =>
                  handleScheduleFromCell(contextMenu.r, contextMenu.c)
                }
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 text-blue-700 font-bold cursor-pointer flex items-center gap-1.5"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                Lên lịch bài viết từ ô này
              </button>
            )}

          <button
            type="button"
            onClick={() => {
              updateActiveSheet((sheet) => clearRangeValues(sheet, normSelection));
              setContextMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            Xóa nội dung ô
          </button>
          <button
            type="button"
            onClick={() => {
              applyRangeStyle({}, true);
              setContextMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            Xóa màu &amp; định dạng
          </button>

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            onClick={handleDeleteSelectedRows}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Xóa dòng đang chọn
          </button>
          <button
            type="button"
            onClick={handleDeleteSelectedCols}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Xóa cột đang chọn
          </button>
        </div>
      )}
    </>
  );
}
