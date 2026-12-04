import {
  DEFAULT_MATRIX_DEPTHS,
  normalizeContentMatrix,
  type ContentMatrixData,
} from "@/lib/content-plan";

export type SheetTextAlign = "left" | "center" | "right";
export type SheetVerticalAlign = "top" | "middle" | "bottom";

export interface MatrixSheetCellStyle {
  bg?: string;
  fg?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: SheetTextAlign;
  vAlign?: SheetVerticalAlign;
  fontSize?: number;
  wrap?: boolean;
}

export interface MatrixSheetCell {
  v?: string;
  s?: MatrixSheetCellStyle;
}

export interface MatrixSheetMerge {
  r: number;
  c: number;
  rs: number;
  cs: number;
}

export interface MatrixSheetTab {
  id: string;
  name: string;
  rows: number;
  cols: number;
  colWidths?: number[];
  cells: Record<string, MatrixSheetCell>;
  merges: MatrixSheetMerge[];
}

export interface MatrixSheetWorkbook {
  activeSheetId: string;
  sheets: MatrixSheetTab[];
}

export interface SheetRange {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export type MatrixSheetTemplateKey =
  | "BRAND_CONTENT"
  | "GROUP_SEEDING"
  | "VIDEO_REELS"
  | "BLANK";

export const SHEET_MAX_ROWS = 80;
export const SHEET_MAX_COLS = 26;
export const DEFAULT_COL_WIDTH = 190;

export const SHEET_FONT_SIZES = [11, 12, 13, 14, 16, 18] as const;

export const SHEET_BG_PALETTE: Array<{ label: string; hex: string }> = [
  // Hàng 1: Trắng & Xám nhẹ
  { label: "Trắng", hex: "#ffffff" },
  { label: "Xám nhạt", hex: "#f8fafc" },
  { label: "Xám ghi", hex: "#f1f5f9" },
  { label: "Xám vừa", hex: "#e2e8f0" },
  { label: "Xám đậm", hex: "#cbd5e1" },
  { label: "Than", hex: "#334155" },
  { label: "Đen nhạt", hex: "#0f172a" },
  // Hàng 2: Xanh lá (chuẩn Brand Content)
  { label: "Lá siêu nhạt", hex: "#f0fdf4" },
  { label: "Lá pastel", hex: "#d9ead3" },
  { label: "Lá cốm", hex: "#b6d7a8" },
  { label: "Lá tươi", hex: "#86efac" },
  { label: "Lá đậm", hex: "#4b8a2f" },
  { label: "Lá rừng", hex: "#38761d" },
  { label: "Lá rêu đậm", hex: "#274e13" },
  // Hàng 3: Vàng & Cam
  { label: "Kem ấm", hex: "#fffbeb" },
  { label: "Vàng nhạt", hex: "#fef3c7" },
  { label: "Vàng nắng", hex: "#fde68a" },
  { label: "Cam nhạt", hex: "#ffedd5" },
  { label: "Cam pastel", hex: "#fed7aa" },
  { label: "Cam đậm", hex: "#ea580c" },
  { label: "Nâu hổ phách", hex: "#92400e" },
  // Hàng 4: Xanh dương & Tím
  { label: "Xanh biển nhạt", hex: "#eff6ff" },
  { label: "Xanh trời pastel", hex: "#dbeafe" },
  { label: "Xanh ngọc nhạt", hex: "#ccfbf1" },
  { label: "Xanh dương đậm", hex: "#1d4ed8" },
  { label: "Tím nhạt", hex: "#f3e8ff" },
  { label: "Tím pastel", hex: "#ddd6fe" },
  { label: "Tím đậm", hex: "#6d28d9" },
  // Hàng 5: Hồng & Đỏ
  { label: "Hồng siêu nhạt", hex: "#fff1f2" },
  { label: "Hồng pastel", hex: "#ffe4e6" },
  { label: "Hồng phấn", hex: "#fbcfe8" },
  { label: "Đỏ nhạt", hex: "#fecaca" },
  { label: "Đỏ nổi", hex: "#dc2626" },
  { label: "Đỏ đô", hex: "#991b1b" },
  { label: "Hồng đậm", hex: "#be185d" },
];

export const SHEET_TEXT_PALETTE: Array<{ label: string; hex: string }> = [
  { label: "Đen mặc định", hex: "#0f172a" },
  { label: "Xám đậm", hex: "#334155" },
  { label: "Xám phụ", hex: "#64748b" },
  { label: "Trắng", hex: "#ffffff" },
  { label: "Vàng kem", hex: "#fef08a" },
  { label: "Xanh lá đậm", hex: "#166534" },
  { label: "Xanh lá tươi", hex: "#15803d" },
  { label: "Xanh dương đậm", hex: "#1d4ed8" },
  { label: "Xanh trời", hex: "#0369a1" },
  { label: "Tím đậm", hex: "#6d28d9" },
  { label: "Cam đậm", hex: "#c2410c" },
  { label: "Nâu vàng", hex: "#92400e" },
  { label: "Đỏ đậm", hex: "#b91c1c" },
  { label: "Hồng đậm", hex: "#be185d" },
];

export function cellKey(r: number, c: number): string {
  return `${r}:${c}`;
}

export function colIndexToLetter(index: number): string {
  let n = index;
  let result = "";
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function formatRangeLabel(range: SheetRange): string {
  const norm = normalizeRange(range);
  const start = `${colIndexToLetter(norm.c1)}${norm.r1 + 1}`;
  if (norm.r1 === norm.r2 && norm.c1 === norm.c2) return start;
  const end = `${colIndexToLetter(norm.c2)}${norm.r2 + 1}`;
  return `${start}:${end}`;
}

export function normalizeRange(range: SheetRange): SheetRange {
  return {
    r1: Math.min(range.r1, range.r2),
    c1: Math.min(range.c1, range.c2),
    r2: Math.max(range.r1, range.r2),
    c2: Math.max(range.c1, range.c2),
  };
}

export function clampRange(range: SheetRange, rows: number, cols: number): SheetRange {
  const norm = normalizeRange(range);
  return {
    r1: Math.max(0, Math.min(rows - 1, norm.r1)),
    c1: Math.max(0, Math.min(cols - 1, norm.c1)),
    r2: Math.max(0, Math.min(rows - 1, norm.r2)),
    c2: Math.max(0, Math.min(cols - 1, norm.c2)),
  };
}

function cleanStyle(style?: MatrixSheetCellStyle): MatrixSheetCellStyle | undefined {
  if (!style) return undefined;
  const out: MatrixSheetCellStyle = {};
  if (style.bg && style.bg !== "#ffffff") out.bg = style.bg;
  if (style.fg && style.fg !== "#0f172a") out.fg = style.fg;
  if (style.bold) out.bold = true;
  if (style.italic) out.italic = true;
  if (style.underline) out.underline = true;
  if (style.strike) out.strike = true;
  if (style.align && style.align !== "left") out.align = style.align;
  if (style.vAlign && style.vAlign !== "middle") out.vAlign = style.vAlign;
  if (style.fontSize && style.fontSize !== 12) out.fontSize = style.fontSize;
  if (style.wrap === false) out.wrap = false;
  return Object.keys(out).length > 0 ? out : undefined;
}

function isEmptyCell(cell?: MatrixSheetCell): boolean {
  if (!cell) return true;
  const hasValue = Boolean(cell.v && cell.v.length > 0);
  const hasStyle = Boolean(cleanStyle(cell.s));
  return !hasValue && !hasStyle;
}

/**
 * Xây map tra cứu nhanh: ô nào là góc trái-trên của merge (anchor) và ô nào bị che bởi merge (covered).
 */
export function buildMergeLookup(merges: MatrixSheetMerge[]): {
  anchorMap: Map<string, MatrixSheetMerge>;
  coveredMap: Map<string, MatrixSheetMerge>;
} {
  const anchorMap = new Map<string, MatrixSheetMerge>();
  const coveredMap = new Map<string, MatrixSheetMerge>();
  for (const m of merges) {
    if (m.rs <= 1 && m.cs <= 1) continue;
    anchorMap.set(cellKey(m.r, m.c), m);
    for (let rr = m.r; rr < m.r + m.rs; rr++) {
      for (let cc = m.c; cc < m.c + m.cs; cc++) {
        if (rr === m.r && cc === m.c) continue;
        coveredMap.set(cellKey(rr, cc), m);
      }
    }
  }
  return { anchorMap, coveredMap };
}

/**
 * Mở rộng vùng chọn sao cho bao trọn mọi ô gộp giao với vùng chọn (tránh merge chồng chéo lỗi bảng HTML).
 */
export function expandRangeForMerges(
  range: SheetRange,
  merges: MatrixSheetMerge[]
): SheetRange {
  let { r1, c1, r2, c2 } = normalizeRange(range);
  let changed = true;
  let guard = 0;
  while (changed && guard < 30) {
    changed = false;
    guard += 1;
    for (const m of merges) {
      const mr2 = m.r + m.rs - 1;
      const mc2 = m.c + m.cs - 1;
      const overlaps = !(mr2 < r1 || m.r > r2 || mc2 < c1 || m.c > c2);
      if (overlaps) {
        if (m.r < r1) {
          r1 = m.r;
          changed = true;
        }
        if (m.c < c1) {
          c1 = m.c;
          changed = true;
        }
        if (mr2 > r2) {
          r2 = mr2;
          changed = true;
        }
        if (mc2 > c2) {
          c2 = mc2;
          changed = true;
        }
      }
    }
  }
  return { r1, c1, r2, c2 };
}

export function rangeHasMerge(
  range: SheetRange,
  merges: MatrixSheetMerge[]
): boolean {
  const { r1, c1, r2, c2 } = normalizeRange(range);
  return merges.some((m) => {
    const mr2 = m.r + m.rs - 1;
    const mc2 = m.c + m.cs - 1;
    return !(mr2 < r1 || m.r > r2 || mc2 < c1 || m.c > c2);
  });
}

export function setCellValue(
  sheet: MatrixSheetTab,
  r: number,
  c: number,
  value: string
): MatrixSheetTab {
  const key = cellKey(r, c);
  const existing = sheet.cells[key];
  const nextCells = { ...sheet.cells };
  const updated: MatrixSheetCell = {
    ...(existing?.s ? { s: existing.s } : {}),
    ...(value.length > 0 ? { v: value } : {}),
  };
  if (isEmptyCell(updated)) {
    delete nextCells[key];
  } else {
    nextCells[key] = updated;
  }
  return { ...sheet, cells: nextCells };
}

export function clearRangeValues(
  sheet: MatrixSheetTab,
  range: SheetRange
): MatrixSheetTab {
  const { r1, c1, r2, c2 } = expandRangeForMerges(range, sheet.merges);
  const nextCells = { ...sheet.cells };
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const key = cellKey(r, c);
      const existing = nextCells[key];
      if (!existing) continue;
      if (existing.s && Object.keys(existing.s).length > 0) {
        nextCells[key] = { s: existing.s };
      } else {
        delete nextCells[key];
      }
    }
  }
  return { ...sheet, cells: nextCells };
}

export function applyStyleToRange(
  sheet: MatrixSheetTab,
  range: SheetRange,
  stylePatch: Partial<MatrixSheetCellStyle>,
  options?: { resetAll?: boolean }
): MatrixSheetTab {
  const { r1, c1, r2, c2 } = expandRangeForMerges(range, sheet.merges);
  const { coveredMap } = buildMergeLookup(sheet.merges);
  const nextCells = { ...sheet.cells };

  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const key = cellKey(r, c);
      if (coveredMap.has(key)) continue;
      const existing = nextCells[key] || {};
      const nextStyle = options?.resetAll
        ? undefined
        : cleanStyle({ ...(existing.s || {}), ...stylePatch });
      const updated: MatrixSheetCell = {
        ...(existing.v ? { v: existing.v } : {}),
        ...(nextStyle ? { s: nextStyle } : {}),
      };
      if (isEmptyCell(updated)) {
        delete nextCells[key];
      } else {
        nextCells[key] = updated;
      }
    }
  }
  return { ...sheet, cells: nextCells };
}

export function mergeRange(
  sheet: MatrixSheetTab,
  range: SheetRange
): { sheet: MatrixSheetTab; mergedRange: SheetRange } {
  const expanded = expandRangeForMerges(
    clampRange(range, sheet.rows, sheet.cols),
    sheet.merges
  );
  const rs = expanded.r2 - expanded.r1 + 1;
  const cs = expanded.c2 - expanded.c1 + 1;
  if (rs <= 1 && cs <= 1) {
    return { sheet, mergedRange: expanded };
  }

  // Gom text từ các ô bên trong (giữ nguyên giá trị góc trên-trái trước, nối thêm các ô khác nếu có chữ)
  const texts: string[] = [];
  const nextCells = { ...sheet.cells };
  const anchorKey = cellKey(expanded.r1, expanded.c1);
  const anchorStyle = nextCells[anchorKey]?.s;

  for (let r = expanded.r1; r <= expanded.r2; r++) {
    for (let c = expanded.c1; c <= expanded.c2; c++) {
      const k = cellKey(r, c);
      const val = (nextCells[k]?.v || "").trim();
      if (val) texts.push(val);
      if (k !== anchorKey) {
        delete nextCells[k];
      }
    }
  }

  const combinedText = texts.join("\n");
  const updatedAnchor: MatrixSheetCell = {
    ...(combinedText ? { v: combinedText } : {}),
    ...(anchorStyle ? { s: anchorStyle } : {}),
  };
  if (isEmptyCell(updatedAnchor)) {
    delete nextCells[anchorKey];
  } else {
    nextCells[anchorKey] = updatedAnchor;
  }

  // Loại bỏ các merge cũ nằm trong vùng mở rộng và thêm merge mới
  const remainingMerges = sheet.merges.filter((m) => {
    const mr2 = m.r + m.rs - 1;
    const mc2 = m.c + m.cs - 1;
    return (
      mr2 < expanded.r1 ||
      m.r > expanded.r2 ||
      mc2 < expanded.c1 ||
      m.c > expanded.c2
    );
  });

  return {
    sheet: {
      ...sheet,
      cells: nextCells,
      merges: [
        ...remainingMerges,
        { r: expanded.r1, c: expanded.c1, rs, cs },
      ],
    },
    mergedRange: expanded,
  };
}

export function unmergeRange(
  sheet: MatrixSheetTab,
  range: SheetRange
): MatrixSheetTab {
  const { r1, c1, r2, c2 } = normalizeRange(range);
  const nextMerges = sheet.merges.filter((m) => {
    const mr2 = m.r + m.rs - 1;
    const mc2 = m.c + m.cs - 1;
    const overlaps = !(mr2 < r1 || m.r > r2 || mc2 < c1 || m.c > c2);
    return !overlaps;
  });
  return { ...sheet, merges: nextMerges };
}

export function insertRowAt(
  sheet: MatrixSheetTab,
  atRow: number
): MatrixSheetTab {
  if (sheet.rows >= SHEET_MAX_ROWS) return sheet;
  const idx = Math.max(0, Math.min(sheet.rows, atRow));
  const nextCells: Record<string, MatrixSheetCell> = {};

  for (const [k, cell] of Object.entries(sheet.cells)) {
    const [rStr, cStr] = k.split(":");
    const r = Number(rStr);
    const c = Number(cStr);
    if (Number.isNaN(r) || Number.isNaN(c)) continue;
    const newR = r >= idx ? r + 1 : r;
    nextCells[cellKey(newR, c)] = cell;
  }

  const nextMerges: MatrixSheetMerge[] = sheet.merges.map((m) => {
    if (m.r >= idx) {
      return { ...m, r: m.r + 1 };
    }
    if (m.r < idx && m.r + m.rs > idx) {
      return { ...m, rs: m.rs + 1 };
    }
    return m;
  });

  return {
    ...sheet,
    rows: sheet.rows + 1,
    cells: nextCells,
    merges: nextMerges,
  };
}

export function deleteRowAt(
  sheet: MatrixSheetTab,
  rowIdx: number
): MatrixSheetTab {
  if (sheet.rows <= 1) return sheet;
  const idx = Math.max(0, Math.min(sheet.rows - 1, rowIdx));

  // Nếu có ô gộp bắt đầu đúng ở dòng bị xóa và kéo dài xuống dưới -> bảo toàn nội dung ở dòng kế tiếp
  const migratedAnchorCells = new Map<string, MatrixSheetCell>();
  for (const m of sheet.merges) {
    if (m.r === idx && m.rs > 1) {
      const orig = sheet.cells[cellKey(m.r, m.c)];
      if (orig) {
        migratedAnchorCells.set(cellKey(idx, m.c), orig);
      }
    }
  }

  const nextCells: Record<string, MatrixSheetCell> = {};
  for (const [k, cell] of Object.entries(sheet.cells)) {
    const [rStr, cStr] = k.split(":");
    const r = Number(rStr);
    const c = Number(cStr);
    if (Number.isNaN(r) || Number.isNaN(c) || r === idx) continue;
    const newR = r > idx ? r - 1 : r;
    nextCells[cellKey(newR, c)] = cell;
  }

  for (const [k, cell] of migratedAnchorCells.entries()) {
    nextCells[k] = cell;
  }

  const nextMerges: MatrixSheetMerge[] = [];
  for (const m of sheet.merges) {
    if (m.r > idx) {
      nextMerges.push({ ...m, r: m.r - 1 });
    } else if (m.r === idx) {
      const nextRs = m.rs - 1;
      if (nextRs > 1 || (nextRs === 1 && m.cs > 1)) {
        nextMerges.push({ ...m, r: idx, rs: nextRs });
      }
    } else if (m.r < idx && m.r + m.rs > idx) {
      const nextRs = m.rs - 1;
      if (nextRs > 1 || (nextRs === 1 && m.cs > 1)) {
        nextMerges.push({ ...m, rs: nextRs });
      }
    } else {
      nextMerges.push(m);
    }
  }

  return {
    ...sheet,
    rows: sheet.rows - 1,
    cells: nextCells,
    merges: nextMerges,
  };
}

export function insertColAt(
  sheet: MatrixSheetTab,
  atCol: number
): MatrixSheetTab {
  if (sheet.cols >= SHEET_MAX_COLS) return sheet;
  const idx = Math.max(0, Math.min(sheet.cols, atCol));
  const nextCells: Record<string, MatrixSheetCell> = {};

  for (const [k, cell] of Object.entries(sheet.cells)) {
    const [rStr, cStr] = k.split(":");
    const r = Number(rStr);
    const c = Number(cStr);
    if (Number.isNaN(r) || Number.isNaN(c)) continue;
    const newC = c >= idx ? c + 1 : c;
    nextCells[cellKey(r, newC)] = cell;
  }

  const nextMerges: MatrixSheetMerge[] = sheet.merges.map((m) => {
    if (m.c >= idx) {
      return { ...m, c: m.c + 1 };
    }
    if (m.c < idx && m.c + m.cs > idx) {
      return { ...m, cs: m.cs + 1 };
    }
    return m;
  });

  const curWidths = Array.from(
    { length: sheet.cols },
    (_, i) => sheet.colWidths?.[i] ?? DEFAULT_COL_WIDTH
  );
  curWidths.splice(idx, 0, DEFAULT_COL_WIDTH);

  return {
    ...sheet,
    cols: sheet.cols + 1,
    colWidths: curWidths,
    cells: nextCells,
    merges: nextMerges,
  };
}

export function deleteColAt(
  sheet: MatrixSheetTab,
  colIdx: number
): MatrixSheetTab {
  if (sheet.cols <= 1) return sheet;
  const idx = Math.max(0, Math.min(sheet.cols - 1, colIdx));

  const migratedAnchorCells = new Map<string, MatrixSheetCell>();
  for (const m of sheet.merges) {
    if (m.c === idx && m.cs > 1) {
      const orig = sheet.cells[cellKey(m.r, m.c)];
      if (orig) {
        migratedAnchorCells.set(cellKey(m.r, idx), orig);
      }
    }
  }

  const nextCells: Record<string, MatrixSheetCell> = {};
  for (const [k, cell] of Object.entries(sheet.cells)) {
    const [rStr, cStr] = k.split(":");
    const r = Number(rStr);
    const c = Number(cStr);
    if (Number.isNaN(r) || Number.isNaN(c) || c === idx) continue;
    const newC = c > idx ? c - 1 : c;
    nextCells[cellKey(r, newC)] = cell;
  }

  for (const [k, cell] of migratedAnchorCells.entries()) {
    nextCells[k] = cell;
  }

  const nextMerges: MatrixSheetMerge[] = [];
  for (const m of sheet.merges) {
    if (m.c > idx) {
      nextMerges.push({ ...m, c: m.c - 1 });
    } else if (m.c === idx) {
      const nextCs = m.cs - 1;
      if (nextCs > 1 || (nextCs === 1 && m.rs > 1)) {
        nextMerges.push({ ...m, c: idx, cs: nextCs });
      }
    } else if (m.c < idx && m.c + m.cs > idx) {
      const nextCs = m.cs - 1;
      if (nextCs > 1 || (nextCs === 1 && m.rs > 1)) {
        nextMerges.push({ ...m, cs: nextCs });
      }
    } else {
      nextMerges.push(m);
    }
  }

  const curWidths = Array.from(
    { length: sheet.cols },
    (_, i) => sheet.colWidths?.[i] ?? DEFAULT_COL_WIDTH
  );
  curWidths.splice(idx, 1);

  return {
    ...sheet,
    cols: sheet.cols - 1,
    colWidths: curWidths,
    cells: nextCells,
    merges: nextMerges,
  };
}

/**
 * Dán bảng copy từ Google Sheets / Excel (TSV) vào bắt đầu từ ô (startR, startC),
 * tự động mở rộng số dòng / số cột nếu cần (trong giới hạn an toàn).
 */
export function pasteTsvIntoSheet(
  sheet: MatrixSheetTab,
  startR: number,
  startC: number,
  rawText: string
): { sheet: MatrixSheetTab; pastedRange: SheetRange } {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  const grid = lines.map((line) => line.split("\t"));
  const maxPasteCols = Math.max(1, ...grid.map((row) => row.length));

  const targetRows = Math.min(
    SHEET_MAX_ROWS,
    Math.max(sheet.rows, startR + grid.length)
  );
  const targetCols = Math.min(
    SHEET_MAX_COLS,
    Math.max(sheet.cols, startC + maxPasteCols)
  );

  const nextWidths = Array.from(
    { length: targetCols },
    (_, i) => sheet.colWidths?.[i] ?? DEFAULT_COL_WIDTH
  );
  const nextCells = { ...sheet.cells };
  const { coveredMap } = buildMergeLookup(sheet.merges);

  let endR = startR;
  let endC = startC;
  for (let dr = 0; dr < grid.length; dr++) {
    const rr = startR + dr;
    if (rr >= targetRows) break;
    endR = rr;
    for (let dc = 0; dc < grid[dr].length; dc++) {
      const cc = startC + dc;
      if (cc >= targetCols) break;
      if (cc > endC) endC = cc;
      const k = cellKey(rr, cc);
      if (coveredMap.has(k)) continue;
      const val = grid[dr][dc];
      const existing = nextCells[k];
      const updated: MatrixSheetCell = {
        ...(existing?.s ? { s: existing.s } : {}),
        ...(val.length > 0 ? { v: val } : {}),
      };
      if (isEmptyCell(updated)) {
        delete nextCells[k];
      } else {
        nextCells[k] = updated;
      }
    }
  }

  return {
    sheet: {
      ...sheet,
      rows: targetRows,
      cols: targetCols,
      colWidths: nextWidths,
      cells: nextCells,
    },
    pastedRange: { r1: startR, c1: startC, r2: endR, c2: endC },
  };
}

export function copyRangeAsTsv(
  sheet: MatrixSheetTab,
  range: SheetRange
): string {
  const { r1, c1, r2, c2 } = normalizeRange(range);
  const rowsOut: string[] = [];
  for (let r = r1; r <= r2; r++) {
    const colsOut: string[] = [];
    for (let c = c1; c <= c2; c++) {
      const val = sheet.cells[cellKey(r, c)]?.v ?? "";
      colsOut.push(val.replace(/\t/g, " ").replace(/\r?\n/g, " "));
    }
    rowsOut.push(colsOut.join("\t"));
  }
  return rowsOut.join("\n");
}

/**
 * Tạo sheet mẫu từ dữ liệu Matrix cũ (hoặc 7 tầng mặc định Brand Content).
 */
export function buildSheetFromLegacyMatrix(
  legacyMatrix?: ContentMatrixData | null,
  sheetId = "sheet-main",
  sheetName = "Matrix Content"
): MatrixSheetTab {
  const data = legacyMatrix ?? {
    depths: DEFAULT_MATRIX_DEPTHS,
    topics: [
      { id: "topic-1", title: "TOPIC: Chủ đề trọng tâm #1" },
      { id: "topic-2", title: "TOPIC: Chủ đề trọng tâm #2" },
    ],
    ideas: [],
  };

  const topicCount = Math.max(2, data.topics.length);
  const rows = 2 + data.depths.length;
  const cols = 2 + topicCount;
  const cells: Record<string, MatrixSheetCell> = {};
  const merges: MatrixSheetMerge[] = [
    { r: 0, c: 0, rs: 2, cs: 1 },
    { r: 0, c: 1, rs: 2, cs: 1 },
    { r: 0, c: 2, rs: 1, cs: topicCount },
  ];

  // Header trái
  cells[cellKey(0, 0)] = {
    v: "Độ sâu",
    s: {
      bg: "#38761d",
      fg: "#ffffff",
      bold: true,
      align: "center",
      vAlign: "middle",
      fontSize: 13,
    },
  };
  cells[cellKey(0, 1)] = {
    v: "Mục tiêu nội dung",
    s: {
      bg: "#38761d",
      fg: "#ffffff",
      bold: true,
      align: "left",
      vAlign: "middle",
      fontSize: 13,
    },
  };
  cells[cellKey(0, 2)] = {
    v: "BRAND CONTENT",
    s: {
      bg: "#274e13",
      fg: "#ffffff",
      bold: true,
      align: "center",
      vAlign: "middle",
      fontSize: 13,
    },
  };

  for (let i = 0; i < topicCount; i++) {
    const topic = data.topics[i];
    cells[cellKey(1, 2 + i)] = {
      v: topic ? topic.title : `TOPIC #${i + 1}`,
      s: {
        bg: "#4b8a2f",
        fg: "#fef08a",
        bold: true,
        align: "left",
        vAlign: "middle",
        fontSize: 12,
      },
    };
  }

  data.depths.forEach((depth, dIdx) => {
    const r = 2 + dIdx;
    cells[cellKey(r, 0)] = {
      v: depth.label,
      s: {
        bg: "#b6d7a8",
        fg: "#0f172a",
        bold: true,
        align: "center",
        vAlign: "middle",
      },
    };
    cells[cellKey(r, 1)] = {
      v: depth.goal,
      s: {
        bg: "#d9ead3",
        fg: "#0f172a",
        align: "left",
        vAlign: "middle",
      },
    };

    for (let i = 0; i < topicCount; i++) {
      const topic = data.topics[i];
      if (!topic) continue;
      const cellIdeas = data.ideas.filter(
        (idea) => idea.topicId === topic.id && idea.depthKey === depth.key
      );
      if (cellIdeas.length > 0) {
        cells[cellKey(r, 2 + i)] = {
          v: cellIdeas
            .map((it) => `• ${it.text}${it.format ? ` [${it.format}]` : ""}`)
            .join("\n"),
          s: { align: "left", vAlign: "top" },
        };
      }
    }
  });

  const colWidths = [130, 220, ...Array.from({ length: topicCount }, () => 260)];

  return {
    id: sheetId,
    name: sheetName,
    rows,
    cols,
    colWidths,
    cells,
    merges,
  };
}

export function createTemplateSheet(
  template: MatrixSheetTemplateKey,
  id?: string,
  name?: string
): MatrixSheetTab {
  const sheetId = id || `sheet-${Date.now().toString(36)}`;

  if (template === "BRAND_CONTENT") {
    return buildSheetFromLegacyMatrix(null, sheetId, name || "Brand Content");
  }

  if (template === "GROUP_SEEDING") {
    const cells: Record<string, MatrixSheetCell> = {
      "0:0": {
        v: "MA TRẬN NỘI DUNG GROUP & SEEDING",
        s: { bg: "#1d4ed8", fg: "#ffffff", bold: true, align: "center", fontSize: 13 },
      },
      "1:0": { v: "Góc tiếp cận", s: { bg: "#dbeafe", fg: "#1d4ed8", bold: true, align: "center" } },
      "1:1": { v: "Mục tiêu", s: { bg: "#dbeafe", fg: "#1d4ed8", bold: true } },
      "1:2": { v: "Bài chia sẻ giá trị", s: { bg: "#dbeafe", fg: "#1d4ed8", bold: true } },
      "1:3": { v: "Bài hỏi đáp / Thảo luận", s: { bg: "#dbeafe", fg: "#1d4ed8", bold: true } },
      "1:4": { v: "Kịch bản Comment điều hướng", s: { bg: "#dbeafe", fg: "#1d4ed8", bold: true } },
      "2:0": { v: "Nỗi đau người mới", s: { bg: "#eff6ff", bold: true, align: "center" } },
      "2:1": { v: "Gợi đồng cảm, kéo tương tác tự nhiên", s: { bg: "#f8fafc" } },
      "3:0": { v: "Review / So sánh thật", s: { bg: "#eff6ff", bold: true, align: "center" } },
      "3:1": { v: "Tăng độ tin cậy, dẫn link khéo", s: { bg: "#f8fafc" } },
      "4:0": { v: "Case study / Kết quả", s: { bg: "#eff6ff", bold: true, align: "center" } },
      "4:1": { v: "Chứng minh hiệu quả thực tế", s: { bg: "#f8fafc" } },
      "5:0": { v: "Hỏi ý kiến cộng đồng", s: { bg: "#eff6ff", bold: true, align: "center" } },
      "5:1": { v: "Tạo luồng comment để seeding kéo traffic", s: { bg: "#f8fafc" } },
    };
    return {
      id: sheetId,
      name: name || "Ma trận Seeding",
      rows: 8,
      cols: 5,
      colWidths: [160, 210, 240, 240, 240],
      cells,
      merges: [{ r: 0, c: 0, rs: 1, cs: 5 }],
    };
  }

  if (template === "VIDEO_REELS") {
    const cells: Record<string, MatrixSheetCell> = {
      "0:0": {
        v: "MA TRẬN Ý TƯỞNG VIDEO / REELS",
        s: { bg: "#6d28d9", fg: "#ffffff", bold: true, align: "center", fontSize: 13 },
      },
      "1:0": { v: "Nhóm nội dung", s: { bg: "#ddd6fe", fg: "#6d28d9", bold: true, align: "center" } },
      "1:1": { v: "Hook 3 giây đầu", s: { bg: "#ddd6fe", fg: "#6d28d9", bold: true } },
      "1:2": { v: "Nội dung chính / Twist", s: { bg: "#ddd6fe", fg: "#6d28d9", bold: true } },
      "1:3": { v: "Định dạng quay", s: { bg: "#ddd6fe", fg: "#6d28d9", bold: true, align: "center" } },
      "1:4": { v: "CTA cuối video", s: { bg: "#ddd6fe", fg: "#6d28d9", bold: true } },
      "2:0": { v: "Bóc trần hiểu lầm", s: { bg: "#f3e8ff", bold: true, align: "center" } },
      "3:0": { v: "Mẹo nhanh 30s", s: { bg: "#f3e8ff", bold: true, align: "center" } },
      "4:0": { v: "Behind the scenes", s: { bg: "#f3e8ff", bold: true, align: "center" } },
      "5:0": { v: "Case khách hàng", s: { bg: "#f3e8ff", bold: true, align: "center" } },
    };
    return {
      id: sheetId,
      name: name || "Ma trận Video",
      rows: 8,
      cols: 5,
      colWidths: [160, 230, 250, 150, 210],
      cells,
      merges: [{ r: 0, c: 0, rs: 1, cs: 5 }],
    };
  }

  // BLANK
  const cells: Record<string, MatrixSheetCell> = {
    "0:0": { v: "Tiêu đề cột 1", s: { bg: "#f1f5f9", bold: true, align: "center" } },
    "0:1": { v: "Tiêu đề cột 2", s: { bg: "#f1f5f9", bold: true, align: "center" } },
    "0:2": { v: "Tiêu đề cột 3", s: { bg: "#f1f5f9", bold: true, align: "center" } },
    "0:3": { v: "Tiêu đề cột 4", s: { bg: "#f1f5f9", bold: true, align: "center" } },
    "0:4": { v: "Tiêu đề cột 5", s: { bg: "#f1f5f9", bold: true, align: "center" } },
  };
  return {
    id: sheetId,
    name: name || "Bảng mới",
    rows: 8,
    cols: 5,
    colWidths: [180, 200, 200, 200, 200],
    cells,
    merges: [],
  };
}

function sanitizeSheetTab(raw: unknown, fallbackIdx: number): MatrixSheetTab {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const rows = Math.max(
    1,
    Math.min(SHEET_MAX_ROWS, Math.trunc(Number(obj.rows) || 8))
  );
  const cols = Math.max(
    1,
    Math.min(SHEET_MAX_COLS, Math.trunc(Number(obj.cols) || 5))
  );
  const id = String(obj.id || `sheet-${fallbackIdx + 1}`);
  const name = String(obj.name || `Trang ${fallbackIdx + 1}`).slice(0, 48);

  const rawWidths = Array.isArray(obj.colWidths) ? obj.colWidths : [];
  const colWidths = Array.from({ length: cols }, (_, i) => {
    const w = Number(rawWidths[i]);
    return Number.isFinite(w) && w >= 72 && w <= 640
      ? Math.round(w)
      : DEFAULT_COL_WIDTH;
  });

  const cells: Record<string, MatrixSheetCell> = {};
  if (obj.cells && typeof obj.cells === "object" && !Array.isArray(obj.cells)) {
    for (const [k, rawCell] of Object.entries(
      obj.cells as Record<string, unknown>
    )) {
      const [rStr, cStr] = k.split(":");
      const r = Number(rStr);
      const c = Number(cStr);
      if (
        !Number.isInteger(r) ||
        !Number.isInteger(c) ||
        r < 0 ||
        r >= rows ||
        c < 0 ||
        c >= cols
      ) {
        continue;
      }
      if (!rawCell || typeof rawCell !== "object" || Array.isArray(rawCell)) {
        continue;
      }
      const rc = rawCell as Record<string, unknown>;
      const v = typeof rc.v === "string" ? rc.v : undefined;
      const rawS =
        rc.s && typeof rc.s === "object" && !Array.isArray(rc.s)
          ? (rc.s as Record<string, unknown>)
          : undefined;
      const s = rawS
        ? cleanStyle({
            bg: typeof rawS.bg === "string" ? rawS.bg : undefined,
            fg: typeof rawS.fg === "string" ? rawS.fg : undefined,
            bold: Boolean(rawS.bold),
            italic: Boolean(rawS.italic),
            underline: Boolean(rawS.underline),
            strike: Boolean(rawS.strike),
            align:
              rawS.align === "center" || rawS.align === "right"
                ? rawS.align
                : "left",
            vAlign:
              rawS.vAlign === "top" || rawS.vAlign === "bottom"
                ? rawS.vAlign
                : "middle",
            fontSize:
              typeof rawS.fontSize === "number" &&
              rawS.fontSize >= 10 &&
              rawS.fontSize <= 24
                ? Math.round(rawS.fontSize)
                : undefined,
            wrap: rawS.wrap === false ? false : true,
          })
        : undefined;
      const cleanedCell: MatrixSheetCell = {
        ...(v && v.length > 0 ? { v } : {}),
        ...(s ? { s } : {}),
      };
      if (!isEmptyCell(cleanedCell)) {
        cells[cellKey(r, c)] = cleanedCell;
      }
    }
  }

  const rawMerges = Array.isArray(obj.merges) ? obj.merges : [];
  const merges: MatrixSheetMerge[] = [];
  for (const m of rawMerges) {
    if (!m || typeof m !== "object" || Array.isArray(m)) continue;
    const rm = m as Record<string, unknown>;
    const r = Math.trunc(Number(rm.r));
    const c = Math.trunc(Number(rm.c));
    const rs = Math.trunc(Number(rm.rs));
    const cs = Math.trunc(Number(rm.cs));
    if (
      !Number.isFinite(r) ||
      !Number.isFinite(c) ||
      !Number.isFinite(rs) ||
      !Number.isFinite(cs)
    ) {
      continue;
    }
    if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
    const clampedRs = Math.max(1, Math.min(rows - r, rs));
    const clampedCs = Math.max(1, Math.min(cols - c, cs));
    if (clampedRs <= 1 && clampedCs <= 1) continue;
    merges.push({ r, c, rs: clampedRs, cs: clampedCs });
  }

  return { id, name, rows, cols, colWidths, cells, merges };
}

/**
 * Chuẩn hóa `MatrixSheetWorkbook` từ raw JSON của 1 kênh.
 * Nếu dự án chưa có `sheetWorkbook`, tự động chuyển đổi từ Matrix Brand Content sẵn có (không mất idea nào).
 */
export function normalizeMatrixSheetWorkbook(
  rawChannelMatrix: unknown,
  defaultTemplate: MatrixSheetTemplateKey = "BRAND_CONTENT"
): { workbook: MatrixSheetWorkbook; isExplicitSheet: boolean } {
  const obj =
    rawChannelMatrix &&
    typeof rawChannelMatrix === "object" &&
    !Array.isArray(rawChannelMatrix)
      ? (rawChannelMatrix as Record<string, unknown>)
      : {};

  const rawWb =
    obj.sheetWorkbook &&
    typeof obj.sheetWorkbook === "object" &&
    !Array.isArray(obj.sheetWorkbook)
      ? (obj.sheetWorkbook as Record<string, unknown>)
      : null;

  if (rawWb && Array.isArray(rawWb.sheets) && rawWb.sheets.length > 0) {
    const sheets = rawWb.sheets
      .slice(0, 12)
      .map((s, idx) => sanitizeSheetTab(s, idx));
    const requestedActive = String(rawWb.activeSheetId || "");
    const activeSheetId = sheets.some((s) => s.id === requestedActive)
      ? requestedActive
      : sheets[0].id;
    return {
      workbook: { activeSheetId, sheets },
      isExplicitSheet: true,
    };
  }

  const legacy = normalizeContentMatrix(rawChannelMatrix);
  const hasLegacyData = legacy.ideas.length > 0 || legacy.topics.length > 1;
  const initialSheet =
    !hasLegacyData && defaultTemplate !== "BRAND_CONTENT"
      ? createTemplateSheet(defaultTemplate, "sheet-main")
      : buildSheetFromLegacyMatrix(
          hasLegacyData ? legacy : null,
          "sheet-main",
          "Matrix Content"
        );
  return {
    workbook: {
      activeSheetId: initialSheet.id,
      sheets: [initialSheet],
    },
    isExplicitSheet: false,
  };
}
