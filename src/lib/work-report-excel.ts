import ExcelJS from "exceljs";
import {
  computeTeamWorkloadSummary,
  formatDateVnShort,
  formatMemberDetailedNatureLine,
  formatMemberNatureBreakdownLine,
  REPORT_STATUS_META,
  type ProjectDetailedTaskRow,
} from "@/lib/report-grouping";
import type {
  WorkReportMemberRow,
  WorkReportProjectRow,
} from "@/lib/work-report-server";
import { formatVnDateTime } from "@/lib/dates";

const FONT_NAME = "Segoe UI";

const COLORS = {
  navyDark: "FF1E3A8A",
  navyHeader: "FF1E40AF",
  navySoft: "FFDBEAFE",
  navyBg: "FFEFF6FF",
  slateHeader: "FF334155",
  slateText: "FF0F172A",
  slateMuted: "FF64748B",
  zebra: "FFF8FAFC",
  subtotalBg: "FFF1F5F9",
  border: "FFCBD5E1",
  borderStrong: "FF94A3B8",
  white: "FFFFFFFF",
  emeraldBg: "FFD1FAE5",
  emeraldText: "FF047857",
  amberBg: "FFFEF3C7",
  amberText: "FFB45309",
  roseBg: "FFFFE4E6",
  roseText: "FFBE123C",
  skyBg: "FFE0F2FE",
  skyText: "FF0369A1",
  violetBg: "FFEDE9FE",
  violetText: "FF5B21B6",
  linkBlue: "FF1D4ED8",
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: COLORS.border } },
  left: { style: "thin", color: { argb: COLORS.border } },
  bottom: { style: "thin", color: { argb: COLORS.border } },
  right: { style: "thin", color: { argb: COLORS.border } },
};

const MEDIUM_BOTTOM_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: COLORS.borderStrong } },
  left: { style: "thin", color: { argb: COLORS.border } },
  bottom: { style: "medium", color: { argb: COLORS.navyHeader } },
  right: { style: "thin", color: { argb: COLORS.border } },
};

function applyBorderRange(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  colStart: number,
  colEnd: number,
  border: Partial<ExcelJS.Borders> = THIN_BORDER
) {
  const row = ws.getRow(rowNum);
  for (let c = colStart; c <= colEnd; c++) {
    row.getCell(c).border = border;
  }
}

function estimateRowHeight(texts: Array<{ text: string; widthChars: number }>): number {
  let maxLines = 1;
  for (const item of texts) {
    if (!item.text) continue;
    const rawLines = item.text.split(/\r?\n/);
    let totalLines = 0;
    for (const line of rawLines) {
      totalLines += Math.max(1, Math.ceil(line.length / Math.max(10, item.widthChars)));
    }
    if (totalLines > maxLines) maxLines = totalLines;
  }
  return Math.min(140, Math.max(22, maxLines * 15.5 + 7));
}

function formatLinkDisplayLabel(url: string, fallbackLabel?: string | null): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "");
    if (host.includes("facebook.com") || host.includes("fb.com")) {
      return "Link Facebook ↗";
    }
    if (host.includes("canva.com")) return "Link Canva ↗";
    if (host.includes("drive.google.com")) return "Link Google Drive ↗";
    if (host.includes("docs.google.com")) return "Link Google Docs/Sheet ↗";
    if (host.includes("tiktok.com")) return "Link TikTok ↗";
    if (host.includes("youtube.com") || host.includes("youtu.be")) {
      return "Link YouTube ↗";
    }
    if (fallbackLabel && fallbackLabel.length <= 28) {
      return `${fallbackLabel} ↗`;
    }
    return `${host} ↗`;
  } catch {
    return fallbackLabel || "Mở link ↗";
  }
}

function writeLinkCell(
  cell: ExcelJS.Cell,
  url: string | null | undefined,
  label?: string | null
) {
  if (!url || !/^https?:\/\//i.test(url)) {
    cell.value = "—";
    cell.font = { name: FONT_NAME, size: 9.5, color: { argb: COLORS.slateMuted } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    return;
  }
  const display = formatLinkDisplayLabel(url, label);
  cell.value = {
    text: display,
    hyperlink: url,
    tooltip: url,
  };
  cell.font = {
    name: FONT_NAME,
    size: 9.5,
    color: { argb: COLORS.linkBlue },
    underline: true,
  };
  cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
}

function styleStatusCell(
  cell: ExcelJS.Cell,
  status: keyof typeof REPORT_STATUS_META,
  wasLate: boolean
) {
  const meta = REPORT_STATUS_META[status] ?? REPORT_STATUS_META.DRAFT;
  cell.value = wasLate ? `${meta.label} (Trễ)` : meta.label;
  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: wasLate && meta.tone !== "done" ? COLORS.roseBg : meta.excelFill },
  };
  cell.font = {
    name: FONT_NAME,
    size: 9.5,
    bold: true,
    color: { argb: wasLate && meta.tone !== "done" ? COLORS.roseText : meta.excelFont },
  };
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
}

function configureLandscapePrint(ws: ExcelJS.Worksheet) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
}

export async function buildWorkReportExcelBuffer(params: {
  period: "WEEKLY" | "MONTHLY";
  periodLabel: string;
  filterLabel?: string;
  exportedByName: string;
  members: WorkReportMemberRow[];
  projects: WorkReportProjectRow[];
  weeklyProjectsForNotes: WorkReportProjectRow[];
  projectTasks: ProjectDetailedTaskRow[];
}): Promise<Buffer> {
  const {
    period,
    periodLabel,
    filterLabel,
    exportedByName,
    members,
    projects,
    weeklyProjectsForNotes,
    projectTasks,
  } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Meta Ecom MKT Hub";
  wb.created = new Date();
  wb.modified = new Date();

  const exportedAtStr = formatVnDateTime(new Date());
  const teamSummary = computeTeamWorkloadSummary(members);
  const periodTitle =
    period === "WEEKLY"
      ? `BÁO CÁO KHỐI LƯỢNG CÔNG VIỆC TUẦN — ${periodLabel}`
      : `BÁO CÁO KHỐI LƯỢNG CÔNG VIỆC THÁNG — ${periodLabel}`;

  // ============================================================================
  // SHEET 1: TỔNG QUAN & KHỐI LƯỢNG
  // ============================================================================
  const ws1 = wb.addWorksheet("Tổng quan & Khối lượng", {
    views: [{ state: "frozen", ySplit: 9 }],
  });
  configureLandscapePrint(ws1);

  ws1.columns = [
    { width: 6 },  // A: STT
    { width: 20 }, // B: Thành viên / Dự án
    { width: 24 }, // C: Vai trò / Tổng việc
    { width: 38 }, // D: Phân bổ khối lượng
    { width: 15 }, // E: Đầu việc
    { width: 15 }, // F: Sản lượng
    { width: 13 }, // G: % Hoàn thành
    { width: 17 }, // H: KPI cá nhân
    { width: 13 }, // I: Đúng hạn
    { width: 11 }, // J: Trễ hạn
    { width: 22 }, // K: Lần sửa / Ghi chú KPI
  ];

  // Row 1: Title banner
  ws1.mergeCells("A1:K1");
  const s1Title = ws1.getCell("A1");
  s1Title.value = periodTitle;
  s1Title.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: COLORS.white } };
  s1Title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyDark } };
  s1Title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws1.getRow(1).height = 34;

  // Row 2: Subtitle metadata
  ws1.mergeCells("A2:K2");
  const s1Sub = ws1.getCell("A2");
  s1Sub.value = `Meta Ecom Team Marketing  •  Xuất lúc: ${exportedAtStr}  •  Người xuất: ${exportedByName}  •  Nhân sự team: ${teamSummary.totalMembers} người (${teamSummary.activeMembers} có việc)${
    filterLabel ? `  •  Bộ lọc: ${filterLabel}` : ""
  }`;
  s1Sub.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: COLORS.navyDark } };
  s1Sub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyBg } };
  s1Sub.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws1.getRow(2).height = 22;

  ws1.getRow(3).height = 8;

  // Rows 4-6: KPI Summary Cards (6 visual blocks across A-K)
  const kpiCards: Array<{
    range: [string, string];
    label: string;
    value: string;
    sub: string;
    fill: string;
    accent: string;
  }> = [
    {
      range: ["A", "B"],
      label: "TỔNG ĐẦU VIỆC",
      value: `${teamSummary.doneTasks} / ${teamSummary.totalTasks}`,
      sub: `${teamSummary.completionRate}% hoàn thành`,
      fill: COLORS.navyBg,
      accent: COLORS.navyDark,
    },
    {
      range: ["C", "D"],
      label: "BÀI VIẾT (SOCIAL / ADS / WEB)",
      value: `${teamSummary.buckets.posts.doneQty} / ${teamSummary.buckets.posts.totalQty} bài`,
      sub: `${teamSummary.buckets.posts.taskCount} đầu việc`,
      fill: COLORS.skyBg,
      accent: COLORS.skyText,
    },
    {
      range: ["E", "F"],
      label: "ẢNH THIẾT KẾ",
      value: `${teamSummary.buckets.images.doneQty} / ${teamSummary.buckets.images.totalQty} ảnh`,
      sub: `${teamSummary.buckets.images.taskCount} đầu việc`,
      fill: COLORS.roseBg,
      accent: COLORS.roseText,
    },
    {
      range: ["G", "H"],
      label: "VIDEO QUAY / DỰNG",
      value: `${teamSummary.buckets.videos.doneQty} / ${teamSummary.buckets.videos.totalQty} video`,
      sub: `${teamSummary.buckets.videos.taskCount} đầu việc`,
      fill: COLORS.amberBg,
      accent: COLORS.amberText,
    },
    {
      range: ["I", "I"],
      label: "VIỆC KHÁC",
      value: `${teamSummary.buckets.others.doneQty} / ${teamSummary.buckets.others.totalQty}`,
      sub: `${teamSummary.buckets.others.taskCount} việc`,
      fill: COLORS.violetBg,
      accent: COLORS.violetText,
    },
    {
      range: ["J", "K"],
      label: "TỶ LỆ ĐÚNG HẠN",
      value: teamSummary.onTimeRate !== null ? `${teamSummary.onTimeRate}%` : "—",
      sub: `Trễ: ${teamSummary.lateCount} • Sửa: ${teamSummary.revisionTotal}`,
      fill: COLORS.emeraldBg,
      accent: COLORS.emeraldText,
    },
  ];

  ws1.getRow(4).height = 18;
  ws1.getRow(5).height = 26;
  ws1.getRow(6).height = 18;

  for (const card of kpiCards) {
    const [c1, c2] = card.range;
    if (c1 !== c2) {
      ws1.mergeCells(`${c1}4:${c2}4`);
      ws1.mergeCells(`${c1}5:${c2}5`);
      ws1.mergeCells(`${c1}6:${c2}6`);
    }
    const labelCell = ws1.getCell(`${c1}4`);
    labelCell.value = card.label;
    labelCell.font = { name: FONT_NAME, size: 8.5, bold: true, color: { argb: COLORS.slateMuted } };
    labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: card.fill } };
    labelCell.alignment = { vertical: "middle", horizontal: "center" };

    const valCell = ws1.getCell(`${c1}5`);
    valCell.value = card.value;
    valCell.font = { name: FONT_NAME, size: 13.5, bold: true, color: { argb: card.accent } };
    valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: card.fill } };
    valCell.alignment = { vertical: "middle", horizontal: "center" };

    const subCell = ws1.getCell(`${c1}6`);
    subCell.value = card.sub;
    subCell.font = { name: FONT_NAME, size: 8.5, color: { argb: COLORS.slateHeader } };
    subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: card.fill } };
    subCell.alignment = { vertical: "middle", horizontal: "center" };
  }
  applyBorderRange(ws1, 4, 1, 11);
  applyBorderRange(ws1, 5, 1, 11);
  applyBorderRange(ws1, 6, 1, 11);

  ws1.getRow(7).height = 10;

  // Row 8: Section 1 Title
  ws1.mergeCells("A8:K8");
  const sec1 = ws1.getCell("A8");
  sec1.value = "I. BẢNG TỔNG HỢP KHỐI LƯỢNG CÔNG VIỆC THEO THÀNH VIÊN (Xếp từ nhiều việc nhất xuống)";
  sec1.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLORS.navyDark } };
  sec1.alignment = { vertical: "middle", horizontal: "left" };
  ws1.getRow(8).height = 24;

  // Row 9: Member Table Header
  const memberHeaders = [
    "STT",
    "Thành viên",
    "Vai trò / Bộ phận",
    "Phân bổ khối lượng chi tiết",
    "Đầu việc (Xong/Giao)",
    "Sản lượng (Xong/Giao)",
    "% Hoàn thành",
    "KPI cá nhân",
    "Đúng hạn",
    "Trễ hạn",
    "Số lần sửa",
  ];
  const headerRow1 = ws1.getRow(9);
  headerRow1.height = 28;
  memberHeaders.forEach((h, i) => {
    const cell = headerRow1.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyHeader } };
    cell.alignment = {
      vertical: "middle",
      horizontal: i >= 4 || i === 0 ? "center" : "left",
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  let rowIdx = 10;
  let sumMemberAssignedTasks = 0;
  let sumMemberDoneTasks = 0;
  let sumMemberAssignedQty = 0;
  let sumMemberDoneQty = 0;
  let sumMemberLate = 0;
  let sumMemberRevisions = 0;

  members.forEach((m, index) => {
    const hasWork = m.assignedCount > 0;
    const assignedQty = m.assignedQuantity ?? m.totalQuantity;
    const doneQty = m.completedQuantity ?? m.totalQuantity;
    const pct = assignedQty > 0 ? Math.round((doneQty / assignedQty) * 100) : 0;

    sumMemberAssignedTasks += m.assignedCount;
    sumMemberDoneTasks += m.completedCount;
    sumMemberAssignedQty += assignedQty;
    sumMemberDoneQty += doneQty;
    sumMemberLate += m.lateCount;
    sumMemberRevisions += m.revisionTotal;

    const natureText = hasWork
      ? formatMemberDetailedNatureLine(m.natureGroups)
      : "Chưa có đầu việc trong kỳ";
    const kpiText =
      m.kpiExpectedQty > 0
        ? `${m.kpiDoneQty}/${m.kpiExpectedQty} (${m.kpiCompletionRate}%)`
        : "—";
    const onTimeText =
      m.completedCount > 0
        ? `${m.onTimeRate}% (${m.onTimeCount})`
        : hasWork
          ? "Chưa xong"
          : "—";

    const row = ws1.getRow(rowIdx);
    row.values = [
      index + 1,
      m.name,
      m.title || "Thành viên",
      natureText,
      `${m.completedCount} / ${m.assignedCount}`,
      `${doneQty} / ${assignedQty}`,
      hasWork ? `${pct}%` : "—",
      kpiText,
      onTimeText,
      m.lateCount,
      m.revisionTotal,
    ];
    row.height = estimateRowHeight([
      { text: natureText, widthChars: 34 },
      { text: m.title || "", widthChars: 22 },
    ]);

    const bg = index % 2 === 1 ? COLORS.zebra : COLORS.white;
    for (let c = 1; c <= 11; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.border = THIN_BORDER;
      cell.font = {
        name: FONT_NAME,
        size: 9.5,
        bold: c === 2 || c === 6,
        italic: !hasWork && c === 4,
        color: {
          argb: !hasWork
            ? COLORS.slateMuted
            : c === 6
              ? COLORS.navyHeader
              : COLORS.slateText,
        },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 1 || c >= 5 ? "center" : "left",
        wrapText: true,
      };
    }

    // Color-code % completion cell
    if (hasWork) {
      const pctCell = row.getCell(7);
      pctCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb:
            pct >= 80
              ? COLORS.emeraldBg
              : pct >= 50
                ? COLORS.amberBg
                : COLORS.roseBg,
        },
      };
      pctCell.font = {
        name: FONT_NAME,
        size: 9.5,
        bold: true,
        color: {
          argb:
            pct >= 80
              ? COLORS.emeraldText
              : pct >= 50
                ? COLORS.amberText
                : COLORS.roseText,
        },
      };
    }

    if (m.lateCount > 0) {
      const lateCell = row.getCell(10);
      lateCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.roseBg } };
      lateCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.roseText } };
    }

    rowIdx += 1;
  });

  // Grand total row for members
  const totalPct =
    teamSummary.totalQuantity > 0
      ? Math.round((teamSummary.doneQuantity / teamSummary.totalQuantity) * 100)
      : 0;
  const totalBucketSummary = [
    teamSummary.buckets.posts.totalQty > 0
      ? `${teamSummary.buckets.posts.doneQty}/${teamSummary.buckets.posts.totalQty} bài`
      : null,
    teamSummary.buckets.images.totalQty > 0
      ? `${teamSummary.buckets.images.doneQty}/${teamSummary.buckets.images.totalQty} ảnh`
      : null,
    teamSummary.buckets.videos.totalQty > 0
      ? `${teamSummary.buckets.videos.doneQty}/${teamSummary.buckets.videos.totalQty} video`
      : null,
    teamSummary.buckets.others.totalQty > 0
      ? `${teamSummary.buckets.others.doneQty}/${teamSummary.buckets.others.totalQty} việc khác`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const totalRow = ws1.getRow(rowIdx);
  totalRow.values = [
    "",
    "TỔNG TOÀN TEAM",
    `${teamSummary.activeMembers}/${teamSummary.totalMembers} nhân sự có việc`,
    totalBucketSummary || "Chưa có sản lượng",
    `${teamSummary.doneTasks} / ${teamSummary.totalTasks}`,
    `${teamSummary.doneQuantity} / ${teamSummary.totalQuantity}`,
    `${totalPct}%`,
    "—",
    teamSummary.onTimeRate !== null ? `${teamSummary.onTimeRate}%` : "—",
    teamSummary.lateCount,
    teamSummary.revisionTotal,
  ];
  totalRow.height = 26;
  for (let c = 1; c <= 11; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navySoft } };
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLORS.navyDark } };
    cell.alignment = {
      vertical: "middle",
      horizontal: c === 1 || c >= 5 ? "center" : "left",
      wrapText: true,
    };
    cell.border = MEDIUM_BOTTOM_BORDER;
  }
  rowIdx += 1;

  if (teamSummary.hasCoAssignedDuplicates) {
    ws1.mergeCells(`A${rowIdx}:K${rowIdx}`);
    const noteCell = ws1.getCell(`A${rowIdx}`);
    noteCell.value = `* Lưu ý: Một số đầu việc đồng phụ trách (tổng lượt phân công ${sumMemberDoneTasks}/${sumMemberAssignedTasks} việc • ${sumMemberDoneQty}/${sumMemberAssignedQty} SL) được ghi nhận cho từng thành viên; dòng TỔNG TOÀN TEAM đã tự động khử trùng lặp để phản ánh đúng sản lượng thực tế của team (Trễ cộng dồn nhân sự: ${sumMemberLate}, Sửa: ${sumMemberRevisions}).`;
    noteCell.font = { name: FONT_NAME, size: 8.5, italic: true, color: { argb: COLORS.slateMuted } };
    noteCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    ws1.getRow(rowIdx).height = 24;
    rowIdx += 1;
  }

  rowIdx += 1;

  // Section 2: Project Summary Table
  ws1.mergeCells(`A${rowIdx}:K${rowIdx}`);
  const sec2 = ws1.getCell(`A${rowIdx}`);
  sec2.value = `II. KHỐI LƯỢNG & TIẾN ĐỘ KPI THEO DỰ ÁN (${periodLabel})`;
  sec2.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLORS.navyDark } };
  sec2.alignment = { vertical: "middle", horizontal: "left" };
  ws1.getRow(rowIdx).height = 24;
  rowIdx += 1;

  const projHeaders = [
    "STT",
    "Dự án",
    "Đầu việc (Xong/Giao)",
    "Tổng SL (Xong/Giao)",
    "Social (Xong/Giao)",
    "Ads (Xong/Giao)",
    "Ảnh (Xong/Giao)",
    "Video (Xong/Giao)",
    "Khác / Seeding",
    "Đúng hạn / Trễ",
    "% Tiến độ",
  ];
  const projHeaderRow = ws1.getRow(rowIdx);
  projHeaderRow.height = 28;
  projHeaders.forEach((h, i) => {
    const cell = projHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.slateHeader } };
    cell.alignment = {
      vertical: "middle",
      horizontal: i === 1 ? "left" : "center",
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
  rowIdx += 1;

  const fmtProjMetric = (done: number, total: number, target: number) => {
    if (done === 0 && total === 0 && target === 0) return "—";
    if (target > 0) {
      return total > 0 ? `${done}/${target} (giao ${total})` : `${done}/${target}`;
    }
    return `${done}/${total}`;
  };

  let projSumTasks = 0;
  let projSumDone = 0;
  let projSumQty = 0;
  let projSumDoneQty = 0;
  let projSumSocial = 0;
  let projSumSocialTotal = 0;
  let projSumSocialTarget = 0;
  let projSumAds = 0;
  let projSumAdsTotal = 0;
  let projSumAdsTarget = 0;
  let projSumImg = 0;
  let projSumImgTotal = 0;
  let projSumImgTarget = 0;
  let projSumVid = 0;
  let projSumVidTotal = 0;
  let projSumVidTarget = 0;
  let projSumOther = 0;
  let projSumOtherTotal = 0;
  let projSumOnTime = 0;
  let projSumLate = 0;

  projects.forEach((p, idx) => {
    const targetSum =
      p.targets.social + p.targets.ads + p.targets.image + p.targets.video;
    const actualForTarget =
      p.actuals.socialDone +
      p.actuals.adsDone +
      p.actuals.imageDone +
      p.actuals.videoDone;
    const pct =
      targetSum > 0
        ? Math.min(100, Math.round((actualForTarget / targetSum) * 100))
        : p.actuals.totalQuantity > 0
          ? Math.round((p.actuals.doneQuantity / p.actuals.totalQuantity) * 100)
          : p.actuals.totalTasks > 0
            ? Math.round((p.actuals.doneTasks / p.actuals.totalTasks) * 100)
            : 0;
    const hasProjectWork = p.actuals.totalTasks > 0 || p.actuals.totalQuantity > 0;

    projSumTasks += p.actuals.totalTasks;
    projSumDone += p.actuals.doneTasks;
    projSumQty += p.actuals.totalQuantity;
    projSumDoneQty += p.actuals.doneQuantity;
    projSumSocial += p.actuals.socialDone;
    projSumSocialTotal += p.actuals.socialTotal;
    projSumSocialTarget += p.targets.social;
    projSumAds += p.actuals.adsDone;
    projSumAdsTotal += p.actuals.adsTotal;
    projSumAdsTarget += p.targets.ads;
    projSumImg += p.actuals.imageDone;
    projSumImgTotal += p.actuals.imageTotal;
    projSumImgTarget += p.targets.image;
    projSumVid += p.actuals.videoDone;
    projSumVidTotal += p.actuals.videoTotal;
    projSumVidTarget += p.targets.video;
    projSumOther += p.actuals.otherDone;
    projSumOtherTotal += p.actuals.otherTotal;
    projSumOnTime += p.actuals.onTimeCount;
    projSumLate += p.actuals.lateCount;

    const onTimeLateText = hasProjectWork
      ? p.actuals.lateCount > 0
        ? `${p.actuals.onTimeCount} đúng / ${p.actuals.lateCount} trễ`
        : `${p.actuals.onTimeCount} đúng hạn`
      : "—";

    const r = ws1.getRow(rowIdx);
    r.values = [
      idx + 1,
      p.name,
      `${p.actuals.doneTasks} / ${p.actuals.totalTasks}`,
      `${p.actuals.doneQuantity} / ${p.actuals.totalQuantity}`,
      fmtProjMetric(p.actuals.socialDone, p.actuals.socialTotal, p.targets.social),
      fmtProjMetric(p.actuals.adsDone, p.actuals.adsTotal, p.targets.ads),
      fmtProjMetric(p.actuals.imageDone, p.actuals.imageTotal, p.targets.image),
      fmtProjMetric(p.actuals.videoDone, p.actuals.videoTotal, p.targets.video),
      fmtProjMetric(p.actuals.otherDone, p.actuals.otherTotal, 0),
      onTimeLateText,
      hasProjectWork || targetSum > 0 ? `${pct}%` : "—",
    ];
    r.height = estimateRowHeight([
      { text: p.name, widthChars: 20 },
      { text: onTimeLateText, widthChars: 14 },
    ]);
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    for (let c = 1; c <= 11; c++) {
      const cell = r.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.font = {
        name: FONT_NAME,
        size: 9.5,
        bold: c === 2 || c === 4 || c === 11,
        color: { argb: c === 4 ? COLORS.navyHeader : COLORS.slateText },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 2 ? "left" : "center",
        wrapText: true,
      };
      cell.border = THIN_BORDER;
    }

    if (hasProjectWork || targetSum > 0) {
      const pctCell = r.getCell(11);
      pctCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb:
            pct >= 80
              ? COLORS.emeraldBg
              : pct >= 50
                ? COLORS.amberBg
                : COLORS.skyBg,
        },
      };
      pctCell.font = {
        name: FONT_NAME,
        size: 9.5,
        bold: true,
        color: {
          argb:
            pct >= 80
              ? COLORS.emeraldText
              : pct >= 50
                ? COLORS.amberText
                : COLORS.skyText,
        },
      };
    }

    if (p.actuals.lateCount > 0) {
      const lateCell = r.getCell(10);
      lateCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.roseText } };
    }

    rowIdx += 1;
  });

  const projTotalTarget =
    projSumSocialTarget + projSumAdsTarget + projSumImgTarget + projSumVidTarget;
  const projTotalActual = projSumSocial + projSumAds + projSumImg + projSumVid;
  const projTotalPct =
    projTotalTarget > 0
      ? Math.min(100, Math.round((projTotalActual / projTotalTarget) * 100))
      : projSumQty > 0
        ? Math.round((projSumDoneQty / projSumQty) * 100)
        : projSumTasks > 0
          ? Math.round((projSumDone / projSumTasks) * 100)
          : 0;

  const projTotalRow = ws1.getRow(rowIdx);
  projTotalRow.values = [
    "",
    "TỔNG CÁC DỰ ÁN",
    `${projSumDone} / ${projSumTasks}`,
    `${projSumDoneQty} / ${projSumQty}`,
    fmtProjMetric(projSumSocial, projSumSocialTotal, projSumSocialTarget),
    fmtProjMetric(projSumAds, projSumAdsTotal, projSumAdsTarget),
    fmtProjMetric(projSumImg, projSumImgTotal, projSumImgTarget),
    fmtProjMetric(projSumVid, projSumVidTotal, projSumVidTarget),
    fmtProjMetric(projSumOther, projSumOtherTotal, 0),
    `${projSumOnTime} đúng / ${projSumLate} trễ`,
    `${projTotalPct}%`,
  ];
  projTotalRow.height = 25;
  for (let c = 1; c <= 11; c++) {
    const cell = projTotalRow.getCell(c);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navySoft } };
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLORS.navyDark } };
    cell.alignment = {
      vertical: "middle",
      horizontal: c === 2 ? "left" : "center",
    };
    cell.border = MEDIUM_BOTTOM_BORDER;
  }

  // ============================================================================
  // SHEET 2: CHI TIẾT THEO NHÂN SỰ (Gom từng khối + Tổng riêng + Link bài/SP)
  // ============================================================================
  const ws2 = wb.addWorksheet("Chi tiết theo Nhân sự", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  configureLandscapePrint(ws2);

  ws2.columns = [
    { width: 6 },  // A: STT
    { width: 22 }, // B: Dự án
    { width: 18 }, // C: Tính chất
    { width: 12 }, // D: Mã
    { width: 46 }, // E: Tên đầu việc
    { width: 10 }, // F: SL giao
    { width: 10 }, // G: Đã xong
    { width: 10 }, // H: Đơn vị
    { width: 19 }, // I: Trạng thái
    { width: 14 }, // J: Deadline / Ngày
    { width: 30 }, // K: Link bài / Sản phẩm
  ];

  ws2.mergeCells("A1:K1");
  const s2Title = ws2.getCell("A1");
  s2Title.value = `CHI TIẾT CÔNG VIỆC THEO NHÂN SỰ — ${periodLabel}`;
  s2Title.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: COLORS.white } };
  s2Title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyDark } };
  s2Title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws2.getRow(1).height = 32;

  ws2.mergeCells("A2:K2");
  const s2Sub = ws2.getCell("A2");
  s2Sub.value = `Gom nhóm theo từng thành viên team (không bao gồm tài khoản Admin) • Bấm trực tiếp vào cột Link bài / Sản phẩm để kiểm tra${
    filterLabel ? ` • Bộ lọc: ${filterLabel}` : ""
  }`;
  s2Sub.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: COLORS.navyDark } };
  s2Sub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyBg } };
  s2Sub.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws2.getRow(2).height = 22;

  ws2.getRow(3).height = 6;

  const s2Headers = [
    "STT",
    "Dự án",
    "Tính chất",
    "Mã",
    "Tên đầu việc",
    "SL giao",
    "Đã xong",
    "Đơn vị",
    "Trạng thái",
    "Deadline / Ngày",
    "Link bài / Sản phẩm",
  ];
  const s2HeaderRow = ws2.getRow(4);
  s2HeaderRow.height = 26;
  s2Headers.forEach((h, i) => {
    const cell = s2HeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyHeader } };
    cell.alignment = {
      vertical: "middle",
      horizontal: [0, 3, 5, 6, 7, 8, 9].includes(i) ? "center" : "left",
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  let r2 = 5;
  for (const m of members) {
    const tasks = m.detailedTasks ?? [];
    const assignedQty = m.assignedQuantity ?? m.totalQuantity;
    const doneQty = m.completedQuantity ?? m.totalQuantity;
    const pct = assignedQty > 0 ? Math.round((doneQty / assignedQty) * 100) : 0;

    // Member group header banner
    ws2.mergeCells(`A${r2}:K${r2}`);
    const bannerCell = ws2.getCell(`A${r2}`);
    const summaryStr =
      tasks.length > 0
        ? `${m.assignedCount} đầu việc  |  ${formatMemberNatureBreakdownLine(m.natureGroups)}  |  Hoàn thành: ${pct}%  |  Đúng hạn: ${
            m.completedCount > 0 ? `${m.onTimeRate}%` : "Chưa xong"
          }`
        : "Chưa có đầu việc được ghi nhận trong kỳ này";
    bannerCell.value = `👤 ${m.name.toUpperCase()} (${m.title || "Thành viên"})  —  ${summaryStr}`;
    bannerCell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: tasks.length > 0 ? COLORS.navyDark : COLORS.slateMuted },
    };
    bannerCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: tasks.length > 0 ? COLORS.navySoft : COLORS.subtotalBg },
    };
    bannerCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws2.getRow(r2).height = 25;
    applyBorderRange(ws2, r2, 1, 11);
    r2 += 1;

    if (tasks.length === 0) {
      ws2.mergeCells(`A${r2}:K${r2}`);
      const emptyCell = ws2.getCell(`A${r2}`);
      emptyCell.value = "—  Chưa có công việc nào trong kỳ báo cáo này.";
      emptyCell.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: COLORS.slateMuted } };
      emptyCell.alignment = { vertical: "middle", horizontal: "left", indent: 2 };
      ws2.getRow(r2).height = 21;
      applyBorderRange(ws2, r2, 1, 11);
      r2 += 1;
      continue;
    }

    tasks.forEach((t, idx) => {
      const row = ws2.getRow(r2);
      const displayDate = formatDateVnShort(t.dueDateStr || t.dateStr);
      row.values = [
        idx + 1,
        t.projectName,
        t.natureLabel,
        t.code,
        t.title,
        t.quantity,
        t.completedQuantity,
        t.unit,
        "",
        displayDate,
        "",
      ];
      row.height = estimateRowHeight([
        { text: t.title, widthChars: 42 },
        { text: t.projectName, widthChars: 20 },
      ]);

      const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
      for (let c = 1; c <= 11; c++) {
        const cell = row.getCell(c);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        cell.font = {
          name: FONT_NAME,
          size: 9.5,
          bold: c === 5,
          color: { argb: c === 4 ? COLORS.slateMuted : COLORS.slateText },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: [1, 4, 6, 7, 8, 9, 10].includes(c) ? "center" : "left",
          wrapText: true,
        };
        cell.border = THIN_BORDER;
      }

      styleStatusCell(row.getCell(9), t.status, t.wasLate);
      writeLinkCell(row.getCell(11), t.outputLink, t.outputLinkLabel);

      r2 += 1;
    });

    // Member subtotal row
    const subRow = ws2.getRow(r2);
    ws2.mergeCells(`A${r2}:E${r2}`);
    subRow.getCell(1).value = `Tổng cộng — ${m.name} (${m.completedCount}/${m.assignedCount} đầu việc)`;
    subRow.getCell(6).value = assignedQty;
    subRow.getCell(7).value = doneQty;
    subRow.getCell(8).value = "SL";
    subRow.getCell(9).value = `Hoàn thành ${pct}%`;
    ws2.mergeCells(`J${r2}:K${r2}`);
    subRow.getCell(10).value = formatMemberNatureBreakdownLine(m.natureGroups);

    subRow.height = 23;
    for (let c = 1; c <= 11; c++) {
      const cell = subRow.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.subtotalBg } };
      cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.navyDark } };
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 1 ? "right" : c >= 10 ? "left" : "center",
      };
      cell.border = MEDIUM_BOTTOM_BORDER;
    }
    r2 += 1;
  }

  // ============================================================================
  // SHEET 3: THEO DỰ ÁN & GHI CHÚ TUẦN
  // ============================================================================
  const ws3 = wb.addWorksheet("Theo Dự án & Ghi chú", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  configureLandscapePrint(ws3);

  ws3.columns = [
    { width: 6 },  // A: STT
    { width: 12 }, // B: Mã
    { width: 44 }, // C: Tên đầu việc
    { width: 18 }, // D: Tính chất
    { width: 20 }, // E: Người phụ trách
    { width: 10 }, // F: SL giao
    { width: 10 }, // G: Đã xong
    { width: 10 }, // H: Đơn vị
    { width: 19 }, // I: Trạng thái
    { width: 14 }, // J: Deadline / Ngày
    { width: 30 }, // K: Link bài / Sản phẩm
  ];

  ws3.mergeCells("A1:K1");
  const s3Title = ws3.getCell("A1");
  s3Title.value = `CÔNG VIỆC THEO DỰ ÁN & GHI CHÚ BÁO CÁO — ${periodLabel}`;
  s3Title.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: COLORS.white } };
  s3Title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyDark } };
  s3Title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws3.getRow(1).height = 32;

  ws3.mergeCells("A2:K2");
  const s3Sub = ws3.getCell("A2");
  s3Sub.value = "Danh sách đầu việc đã khử trùng lặp theo từng dự án (hiển thị đủ người đồng phụ trách) kèm Ghi chú nổi bật / Vướng mắc / Đề xuất";
  s3Sub.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: COLORS.navyDark } };
  s3Sub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyBg } };
  s3Sub.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws3.getRow(2).height = 22;

  ws3.getRow(3).height = 6;

  const s3Headers = [
    "STT",
    "Mã",
    "Tên đầu việc",
    "Tính chất",
    "Người phụ trách",
    "SL giao",
    "Đã xong",
    "Đơn vị",
    "Trạng thái",
    "Deadline / Ngày",
    "Link bài / Sản phẩm",
  ];
  const s3HeaderRow = ws3.getRow(4);
  s3HeaderRow.height = 26;
  s3Headers.forEach((h, i) => {
    const cell = s3HeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyHeader } };
    cell.alignment = {
      vertical: "middle",
      horizontal: [0, 1, 5, 6, 7, 8, 9].includes(i) ? "center" : "left",
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  // Group projectTasks by projectName (preserving project order + "Không thuộc dự án" at end)
  const groupedByProject = new Map<string, ProjectDetailedTaskRow[]>();
  for (const p of projects) {
    groupedByProject.set(p.name, []);
  }
  for (const t of projectTasks) {
    const list = groupedByProject.get(t.projectName);
    if (list) list.push(t);
    else groupedByProject.set(t.projectName, [t]);
  }

  let r3 = 5;
  for (const [projName, list] of groupedByProject.entries()) {
    if (list.length === 0) continue;
    const totalQty = list.reduce((s, t) => s + t.quantity, 0);
    const doneQty = list.reduce((s, t) => s + t.completedQuantity, 0);
    const doneCount = list.filter((t) => t.completedQuantity > 0).length;
    const pct = totalQty > 0 ? Math.round((doneQty / totalQty) * 100) : 0;

    ws3.mergeCells(`A${r3}:K${r3}`);
    const pBanner = ws3.getCell(`A${r3}`);
    pBanner.value = `📁 ${projName}  —  ${doneCount}/${list.length} đầu việc  |  Sản lượng: ${doneQty}/${totalQty} (${pct}%)`;
    pBanner.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLORS.navyDark } };
    pBanner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navySoft } };
    pBanner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws3.getRow(r3).height = 24;
    applyBorderRange(ws3, r3, 1, 11);
    r3 += 1;

    list.forEach((t, idx) => {
      const row = ws3.getRow(r3);
      const assigneeStr =
        t.assigneeNames.length > 0 ? t.assigneeNames.join(", ") : "Chưa gán";
      row.values = [
        idx + 1,
        t.code,
        t.title,
        t.natureLabel,
        assigneeStr,
        t.quantity,
        t.completedQuantity,
        t.unit,
        "",
        formatDateVnShort(t.dueDateStr || t.dateStr),
        "",
      ];
      row.height = estimateRowHeight([
        { text: t.title, widthChars: 42 },
        { text: assigneeStr, widthChars: 18 },
      ]);
      const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
      for (let c = 1; c <= 11; c++) {
        const cell = row.getCell(c);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        cell.font = {
          name: FONT_NAME,
          size: 9.5,
          bold: c === 3,
          color: { argb: c === 2 ? COLORS.slateMuted : COLORS.slateText },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: [1, 2, 6, 7, 8, 9, 10].includes(c) ? "center" : "left",
          wrapText: true,
        };
        cell.border = THIN_BORDER;
      }
      styleStatusCell(row.getCell(9), t.status, t.wasLate);
      writeLinkCell(row.getCell(11), t.outputLink, t.outputLinkLabel);
      r3 += 1;
    });
  }

  if (r3 === 5) {
    ws3.mergeCells("A5:K5");
    const emptyProj = ws3.getCell("A5");
    emptyProj.value = "Chưa có đầu việc nào trong kỳ báo cáo này.";
    emptyProj.font = { name: FONT_NAME, size: 10, italic: true, color: { argb: COLORS.slateMuted } };
    emptyProj.alignment = { vertical: "middle", horizontal: "center" };
    ws3.getRow(5).height = 24;
    applyBorderRange(ws3, 5, 1, 11);
    r3 = 6;
  }

  // Weekly Report Notes section at bottom of Sheet 3
  r3 += 1;
  ws3.mergeCells(`A${r3}:K${r3}`);
  const noteSec = ws3.getCell(`A${r3}`);
  noteSec.value = "GHI CHÚ BÁO CÁO TUẦN — ĐIỂM NỔI BẬT · VƯỚNG MẮC · ĐỀ XUẤT TUẦN TỚI";
  noteSec.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLORS.navyDark } };
  noteSec.alignment = { vertical: "middle", horizontal: "left" };
  ws3.getRow(r3).height = 24;
  r3 += 1;

  ws3.mergeCells(`A${r3}:B${r3}`);
  ws3.mergeCells(`C${r3}:E${r3}`);
  ws3.mergeCells(`F${r3}:H${r3}`);
  ws3.mergeCells(`I${r3}:K${r3}`);
  const nhRow = ws3.getRow(r3);
  nhRow.height = 24;
  ws3.getCell(`A${r3}`).value = "Dự án";
  ws3.getCell(`C${r3}`).value = "Kết quả nổi bật";
  ws3.getCell(`F${r3}`).value = "Vướng mắc / Phát sinh";
  ws3.getCell(`I${r3}`).value = "Đề xuất tuần tới";
  for (let c = 1; c <= 11; c++) {
    const cell = nhRow.getCell(c);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.slateHeader } };
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.white } };
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    cell.border = THIN_BORDER;
  }
  r3 += 1;

  const realWeeklyNoteProjects = weeklyProjectsForNotes.filter(
    (p) => p.projectId !== "__NO_PROJECT__"
  );
  const projectsWithOrAllNotes = realWeeklyNoteProjects.filter(
    (p) =>
      p.note &&
      (p.note.highlights?.trim() ||
        p.note.blockers?.trim() ||
        p.note.proposals?.trim())
  );
  const noteRowsToRender =
    projectsWithOrAllNotes.length > 0
      ? projectsWithOrAllNotes
      : realWeeklyNoteProjects;

  noteRowsToRender.forEach((p, idx) => {
    const hl = p.note?.highlights?.trim() || "—";
    const bl = p.note?.blockers?.trim() || "—";
    const pr = p.note?.proposals?.trim() || "—";

    ws3.mergeCells(`A${r3}:B${r3}`);
    ws3.mergeCells(`C${r3}:E${r3}`);
    ws3.mergeCells(`F${r3}:H${r3}`);
    ws3.mergeCells(`I${r3}:K${r3}`);

    ws3.getCell(`A${r3}`).value = p.name;
    ws3.getCell(`C${r3}`).value = hl;
    ws3.getCell(`F${r3}`).value = bl;
    ws3.getCell(`I${r3}`).value = pr;

    const row = ws3.getRow(r3);
    row.height = estimateRowHeight([
      { text: p.name, widthChars: 18 },
      { text: hl, widthChars: 50 },
      { text: bl, widthChars: 28 },
      { text: pr, widthChars: 42 },
    ]);
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    for (let c = 1; c <= 11; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.font = {
        name: FONT_NAME,
        size: 9.5,
        bold: c <= 2,
        color: { argb: COLORS.slateText },
      };
      cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
      cell.border = THIN_BORDER;
    }
    r3 += 1;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
