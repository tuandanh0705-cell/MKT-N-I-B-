import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getOrCreateAppSecret } from "@/lib/webpush";
import { parseVnDateTimeLocalToIso } from "@/lib/dates";
import {
  createExternalOrderTask,
  isPublicIntakeEnabled,
} from "@/lib/external-order-server";

function buildAppsScriptSnippet(endpointUrl: string, secret: string) {
  return `function onFormSubmit(e) {
  var named = e.namedValues || {};
  function pick(keys, fallback) {
    for (var i = 0; i < keys.length; i++) {
      var val = named[keys[i]];
      if (val && val[0]) return String(val[0]).trim();
    }
    return fallback || "";
  }

  var payload = {
    senderName: pick(["Họ và tên", "Người yêu cầu", "Name"], "Phòng ban ngoài"),
    senderDepartment: pick(["Phòng ban", "Bộ phận", "Department"], "Đối tác / Ngoài team MKT"),
    senderContact: pick(["Email", "SĐT / Zalo", "Liên hệ"], ""),
    projectSlug: pick(["Dự án", "Mã dự án", "Project"], ""),
    title: pick(["Tên công việc", "Tiêu đề yêu cầu", "Yêu cầu"], "Yêu cầu từ Google Form"),
    description: pick(["Mô tả chi tiết", "Nội dung yêu cầu", "Mô tả"], ""),
    briefUrl: pick(["Link tài liệu / Drive", "Link tham khảo", "Tài liệu"], ""),
    platform: pick(["Kênh đăng", "Nền tảng"], "Fanpage"),
    taskType: pick(["Loại công việc"], "MEDIA_IMAGE"),
    quantity: Number(pick(["Số lượng"], "1")) || 1,
    sizeSpec: pick(["Kích thước", "Tỷ lệ"], ""),
    dueAt: pick(["Deadline mong muốn", "Ngày cần hàng"], "")
  };

  UrlFetchApp.fetch("${endpointUrl}", {
    method: "post",
    contentType: "application/json",
    headers: { "x-intake-secret": "${secret}" },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}`;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  if (user.role !== "LEADER") {
    return NextResponse.json(
      { error: "Chỉ Leader mới xem được cấu hình Cổng Nhận Đơn." },
      { status: 403 }
    );
  }

  const [secret, publicIntakeEnabled] = await Promise.all([
    getOrCreateAppSecret("google_form_intake_secret", "INTAKE_SECRET"),
    isPublicIntakeEnabled(),
  ]);
  const origin =
    process.env.APP_URL ||
    new URL(request.url).origin ||
    "http://localhost:3000";
  const cleanOrigin = origin.replace(/\/$/, "");
  const endpointUrl = `${cleanOrigin}/api/intake/google-form`;
  const publicFormUrl = `${cleanOrigin}/order-ngoai`;

  return NextResponse.json({
    endpointUrl,
    publicFormUrl,
    publicIntakeEnabled,
    secret,
    appsScriptSnippet: buildAppsScriptSnippet(endpointUrl, secret),
  });
}

export async function POST(request: Request) {
  try {
    const expectedSecret = await getOrCreateAppSecret(
      "google_form_intake_secret",
      "INTAKE_SECRET"
    );
    const { searchParams } = new URL(request.url);
    const headerSecret = request.headers.get("x-intake-secret") || "";
    const querySecret = searchParams.get("secret") || "";

    let sessionUser = null;
    const secretValid =
      Boolean(expectedSecret) &&
      (headerSecret === expectedSecret || querySecret === expectedSecret);

    if (!secretValid) {
      sessionUser = await getCurrentUser();
      if (!sessionUser || sessionUser.role !== "LEADER") {
        return NextResponse.json(
          { error: "Sai hoặc thiếu x-intake-secret cho Google Form Webhook." },
          { status: 401 }
        );
      }
    }

    const body = (await request.json()) as Record<string, unknown>;
    const title = String(body.title ?? "").trim();
    if (!title) {
      return NextResponse.json(
        { error: "Thiếu tiêu đề công việc từ Google Form." },
        { status: 400 }
      );
    }

    const rawDue = String(body.dueAt ?? "").trim();
    let dueAt: Date | null = null;
    if (rawDue) {
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(rawDue)
        ? parseVnDateTimeLocalToIso(`${rawDue}T17:30`)
        : parseVnDateTimeLocalToIso(rawDue);
      dueAt = iso ? new Date(iso) : null;
    }

    const briefUrl = String(body.briefUrl ?? "").trim();
    const { task, timing } = await createExternalOrderTask({
      source: "GOOGLE_FORM",
      title,
      senderName: String(body.senderName ?? "Phòng ban ngoài").trim(),
      senderDepartment: String(
        body.senderDepartment ?? "Phòng ban khác"
      ).trim(),
      senderContact: String(body.senderContact ?? "").trim(),
      description: String(body.description ?? ""),
      taskType: String(body.taskType ?? "MEDIA_IMAGE"),
      platform: String(body.platform ?? "Fanpage"),
      quantity: Number(body.quantity ?? 1) || 1,
      dueAt,
      projectRef: String(body.projectId ?? body.projectSlug ?? ""),
      briefUrls: briefUrl ? [briefUrl] : [],
      sizeSpec: String(body.sizeSpec ?? ""),
      actorLeaderId: sessionUser?.id || null,
    });

    return NextResponse.json(
      {
        ok: true,
        task,
        ruleD7Warning: timing.warningMessage,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Google form intake error:", err);
    return NextResponse.json(
      { error: "Không thể tiếp nhận dữ liệu từ Google Form." },
      { status: 500 }
    );
  }
}
