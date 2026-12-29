export interface TikTokGoogleSheetItem {
  id: string;
  title: string;
  url: string;
  spreadsheetId: string | null;
  gid: string | null;
  isPublishedReadOnly: boolean;
  addedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedSheetLink {
  canonicalUrl: string;
  embedFullUrl: string;
  embedMinimalUrl: string;
  spreadsheetId: string | null;
  gid: string | null;
  isGoogleSheet: boolean;
  isPublishedReadOnly: boolean;
}

/**
 * Chuẩn hóa link Google Sheet (hoặc bảng tính HTTPS khác) thành link gốc & link nhúng đồng bộ 2 chiều.
 * - Hỗ trợ mọi dạng link Google Sheets: /edit, /view, /preview, /copy, /htmlview, /u/0/d/{id}, link rút gọn /d/{id}, link kèm ?gid= hoặc #gid=.
 * - Phát hiện link Publish to web (/d/e/2PACX-... hoặc /pubhtml) vì dạng này chỉ cho xem (read-only).
 */
export function parseGoogleSheetUrl(
  rawInput: unknown
): { ok: true; data: ParsedSheetLink } | { ok: false; error: string } {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) {
    return { ok: false, error: "Vui lòng dán đường link Google Sheet." };
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error:
        "Đường link chưa đúng định dạng (VD: https://docs.google.com/spreadsheets/d/.../edit).",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Chỉ hỗ trợ đường dẫn http:// hoặc https://.",
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    return {
      ok: false,
      error: "Tên miền của đường link không hợp lệ.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isGoogleDocsHost = host === "docs.google.com";
  const path = parsed.pathname;

  // Tách gid từ query hoặc hash (#gid=123456)
  const queryGid = parsed.searchParams.get("gid");
  const hashGidMatch = parsed.hash.match(/gid=(\d+)/i);
  const gid = (queryGid || hashGidMatch?.[1] || "").trim() || null;

  if (isGoogleDocsHost && /\/spreadsheets\//i.test(path)) {
    // 1. Dạng Publish to Web: /spreadsheets/d/e/2PACX-.../pubhtml
    const pubMatch = path.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/e\/([a-zA-Z0-9-_]+)/i);
    if (pubMatch) {
      const pubBase = `https://docs.google.com/spreadsheets/d/e/${pubMatch[1]}/pubhtml`;
      const params = new URLSearchParams();
      params.set("widget", "true");
      params.set("headers", "false");
      if (gid) params.set("gid", gid);
      const pubUrl = `${pubBase}?${params.toString()}`;
      return {
        ok: true,
        data: {
          canonicalUrl: parsed.toString(),
          embedFullUrl: pubUrl,
          embedMinimalUrl: pubUrl,
          spreadsheetId: null,
          gid,
          isGoogleSheet: true,
          isPublishedReadOnly: true,
        },
      };
    }

    // 2. Dạng Google Sheet chuẩn: /spreadsheets/d/{SPREADSHEET_ID}/...
    const stdMatch = path.match(
      /\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]{10,})/i
    );
    if (stdMatch) {
      const spreadsheetId = stdMatch[1];
      const isExplicitPub = /\/pub(?:html)?(?:\/|$)/i.test(path);
      const hashSuffix = gid ? `#gid=${gid}` : "";
      const canonicalUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?usp=sharing${hashSuffix}`;
      const embedFullUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?usp=sharing${hashSuffix}`;
      const embedMinimalUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?usp=sharing&rm=minimal${hashSuffix}`;

      return {
        ok: true,
        data: {
          canonicalUrl,
          embedFullUrl,
          embedMinimalUrl,
          spreadsheetId,
          gid,
          isGoogleSheet: true,
          isPublishedReadOnly: isExplicitPub,
        },
      };
    }

    return {
      ok: false,
      error:
        "Link Google Sheets thiếu mã bảng tính (/spreadsheets/d/...). Hãy copy link từ thanh địa chỉ hoặc nút Chia sẻ.",
    };
  }

  // Hỗ trợ thêm link bảng tính online khác (Excel Online / Lark / Airtable...) nếu là HTTPS hợp lệ
  const safeUrl = parsed.toString();
  return {
    ok: true,
    data: {
      canonicalUrl: safeUrl,
      embedFullUrl: safeUrl,
      embedMinimalUrl: safeUrl,
      spreadsheetId: null,
      gid,
      isGoogleSheet: false,
      isPublishedReadOnly: false,
    },
  };
}

export function getEmbedUrlsForTikTokSheet(item: Pick<TikTokGoogleSheetItem, "url">): {
  embedFullUrl: string;
  embedMinimalUrl: string;
  isGoogleSheet: boolean;
  isPublishedReadOnly: boolean;
} {
  const parsed = parseGoogleSheetUrl(item.url);
  if (!parsed.ok) {
    return {
      embedFullUrl: item.url,
      embedMinimalUrl: item.url,
      isGoogleSheet: false,
      isPublishedReadOnly: false,
    };
  }
  return {
    embedFullUrl: parsed.data.embedFullUrl,
    embedMinimalUrl: parsed.data.embedMinimalUrl,
    isGoogleSheet: parsed.data.isGoogleSheet,
    isPublishedReadOnly: parsed.data.isPublishedReadOnly,
  };
}

export function normalizeTikTokGoogleSheets(
  overviewJson: unknown
): TikTokGoogleSheetItem[] {
  const obj =
    overviewJson &&
    typeof overviewJson === "object" &&
    !Array.isArray(overviewJson)
      ? (overviewJson as Record<string, unknown>)
      : {};
  const rawList = obj.tiktokGoogleSheets;
  if (!Array.isArray(rawList)) return [];

  const out: TikTokGoogleSheetItem[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const r = raw as Record<string, unknown>;
    const rawUrl = String(r.url ?? "").trim();
    const parsed = parseGoogleSheetUrl(rawUrl);
    if (!parsed.ok) continue;

    const id = String(r.id ?? "").trim() || `ttgs-${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const title =
      String(r.title ?? "").trim().slice(0, 120) ||
      `Sheet kịch bản ${out.length + 1}`;

    out.push({
      id,
      title,
      url: parsed.data.canonicalUrl,
      spreadsheetId: parsed.data.spreadsheetId,
      gid: parsed.data.gid,
      isPublishedReadOnly: parsed.data.isPublishedReadOnly,
      addedByName: r.addedByName ? String(r.addedByName).trim() : null,
      createdAt: String(r.createdAt ?? new Date().toISOString()),
      updatedAt: String(r.updatedAt ?? new Date().toISOString()),
    });
  }

  return out;
}

export function makeTikTokGoogleSheetId(): string {
  return `ttgs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}
