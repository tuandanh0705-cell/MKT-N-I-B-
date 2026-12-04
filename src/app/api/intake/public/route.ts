import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { TASK_TYPE_META } from "@/lib/constants";
import { parseVnDateTimeLocalToIso } from "@/lib/dates";
import {
  buildPublicOrderTrackPath,
  getPublicOrderStage,
} from "@/lib/external-order";
import {
  createExternalOrderTask,
  isPublicIntakeEnabled,
  setPublicIntakeEnabled,
} from "@/lib/external-order-server";
import {
  extractAssetPreviewImageUrl,
  getAssetDomainLabel,
  sortAssetsForDisplay,
} from "@/lib/output-helpers";
import {
  buildPublicAssetImagePath,
  isAssetImagePath,
  isDataImageUri,
} from "@/lib/inline-media";
import type { VideoOrderKind } from "@/lib/media-brief";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const rateLimitStore = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "local";
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entries = (rateLimitStore.get(ip) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (entries.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitStore.set(ip, entries);
    return false;
  }
  entries.push(now);
  rateLimitStore.set(ip, entries);
  return true;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = (searchParams.get("code") || "").trim();

    if (code) {
      const task = await prisma.task.findFirst({
        where: {
          code: { equals: code, mode: "insensitive" },
          isOutsideDepartment: true,
          deletedAt: null,
        },
        select: {
          code: true,
          title: true,
          taskType: true,
          platform: true,
          quantity: true,
          status: true,
          dueAt: true,
          isRushOrder: true,
          externalSenderName: true,
          externalDepartment: true,
          externalPublicNote: true,
          createdAt: true,
          updatedAt: true,
          completedAt: true,
          project: {
            select: { name: true, color: true },
          },
          assets: {
            where: {
              kind: { in: ["DEMO", "FINAL", "PUBLISHED_LINK"] },
            },
            orderBy: [
              { sortOrder: "asc" },
              { createdAt: "asc" },
              { version: "asc" },
            ],
            select: {
              id: true,
              kind: true,
              label: true,
              url: true,
              version: true,
              sortOrder: true,
              createdAt: true,
            },
          },
          _count: {
            select: { comments: true },
          },
        },
      });

      if (!task) {
        return NextResponse.json(
          {
            error:
              "Không tìm thấy đơn với mã này. Vui lòng kiểm tra lại mã đơn (vd: DNT-EXT-01-42).",
          },
          { status: 404 }
        );
      }

      const stage = getPublicOrderStage(task.status);
      const orderedAssets = sortAssetsForDisplay(task.assets);
      const demoAssets = orderedAssets
        .map((a) => {
          const trimmed = (a.url || "").trim();
          const isInlineImage =
            isDataImageUri(trimmed) || isAssetImagePath(trimmed);
          const isHttpUrl = /^https?:\/\//i.test(trimmed);
          if (!isInlineImage && !isHttpUrl) return null;

          const publicUrl = isInlineImage
            ? buildPublicAssetImagePath(a.id, task.code)
            : trimmed;
          const previewUrl = isInlineImage
            ? publicUrl
            : extractAssetPreviewImageUrl(trimmed);

          return {
            id: a.id,
            kind: a.kind,
            label: a.label,
            url: publicUrl,
            previewUrl,
            isInlineImage,
            domainLabel: isInlineImage
              ? "Ảnh Demo tải lên"
              : getAssetDomainLabel(trimmed),
            version: a.version,
            createdAt: a.createdAt,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const deliverables = stage.isCompleted
        ? demoAssets
            .filter((a) => a.kind === "FINAL" || a.kind === "PUBLISHED_LINK")
            .map((a) => ({
              id: a.id,
              kind: a.kind,
              label: a.label,
              url: a.url,
              createdAt: a.createdAt,
            }))
        : [];

      return NextResponse.json({
        order: {
          code: task.code,
          title: task.title.replace(/^\[Ngoài Team\]\s*/i, ""),
          taskType: task.taskType,
          taskTypeLabel:
            TASK_TYPE_META[task.taskType]?.label || "Yêu cầu Marketing",
          platform: task.platform,
          quantity: task.quantity,
          status: task.status,
          stage,
          dueAt: task.dueAt,
          isRushOrder: task.isRushOrder,
          externalSenderName: task.externalSenderName,
          externalDepartment: task.externalDepartment,
          externalPublicNote: task.externalPublicNote,
          projectName: task.project.name,
          projectColor: task.project.color,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          completedAt: task.completedAt,
          commentCount: task._count.comments,
          demoAssets,
          deliverables,
        },
      });
    }

    const [enabled, projects] = await Promise.all([
      isPublicIntakeEnabled(),
      prisma.project.findMany({
        where: { isActive: true, slug: { not: "don-ngoai-team" } },
        orderBy: { createdAt: "asc" },
        select: { id: true, slug: true, name: true, color: true },
      }),
    ]);

    return NextResponse.json({ enabled, projects });
  } catch (err) {
    console.error("Public intake GET error:", err);
    return NextResponse.json(
      { error: "Không tải được dữ liệu cổng đặt đơn." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const enabled = await isPublicIntakeEnabled();
    if (!enabled) {
      return NextResponse.json(
        {
          error:
            "Cổng nhận đơn trực tuyến hiện đang tạm đóng. Vui lòng liên hệ trực tiếp Team Marketing.",
        },
        { status: 403 }
      );
    }

    const ip = getClientIp(request);
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        {
          error:
            "Bạn đã gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
        },
        { status: 429 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;

    // Honeypot chống bot spam
    if (body.website && String(body.website).trim() !== "") {
      return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
    }

    const senderName = String(body.senderName ?? "").trim();
    const senderDepartment = String(body.senderDepartment ?? "").trim();
    const senderContact = String(body.senderContact ?? "").trim();
    const title = String(body.title ?? "").trim();

    if (!senderName) {
      return NextResponse.json(
        { error: "Vui lòng nhập họ và tên người yêu cầu." },
        { status: 400 }
      );
    }
    if (!senderDepartment) {
      return NextResponse.json(
        { error: "Vui lòng chọn hoặc nhập phòng ban / bộ phận." },
        { status: 400 }
      );
    }
    if (!senderContact) {
      return NextResponse.json(
        { error: "Vui lòng nhập SĐT, Zalo hoặc Email để Team MKT liên hệ." },
        { status: 400 }
      );
    }
    if (!title) {
      return NextResponse.json(
        { error: "Vui lòng nhập tiêu đề yêu cầu." },
        { status: 400 }
      );
    }

    const rawDue = String(body.dueAt ?? "").trim();
    let parsedDueIso: string | null = null;
    if (rawDue) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDue)) {
        parsedDueIso = parseVnDateTimeLocalToIso(`${rawDue}T17:30`);
      } else {
        parsedDueIso = parseVnDateTimeLocalToIso(rawDue);
      }
    }
    const dueAt = parsedDueIso ? new Date(parsedDueIso) : null;

    const rawUrls: string[] = [];
    if (Array.isArray(body.briefUrls)) {
      for (const u of body.briefUrls) {
        if (typeof u === "string" && u.trim()) rawUrls.push(u.trim());
      }
    }
    if (typeof body.briefUrl === "string" && body.briefUrl.trim()) {
      rawUrls.push(body.briefUrl.trim());
    }

    const videoKind: VideoOrderKind | undefined =
      body.videoKind === "EDIT_ONLY" || body.videoKind === "SHOOT_AND_EDIT"
        ? body.videoKind
        : undefined;

    const rawBriefItems = Array.isArray(body.briefItems)
      ? body.briefItems
          .slice(0, 20)
          .filter((item): item is Record<string, unknown> =>
            Boolean(item && typeof item === "object")
          )
          .map((item) => ({
            id: typeof item.id === "string" ? item.id : "",
            label: typeof item.label === "string" ? item.label : "",
            ratio: typeof item.ratio === "string" ? item.ratio : "",
            content: typeof item.content === "string" ? item.content : "",
            mainText: typeof item.mainText === "string" ? item.mainText : "",
            subText: typeof item.subText === "string" ? item.subText : "",
            illustration:
              typeof item.illustration === "string" ? item.illustration : "",
            ref: typeof item.ref === "string" ? item.ref : "",
            note: typeof item.note === "string" ? item.note : "",
            visualNote: typeof item.visualNote === "string" ? item.visualNote : "",
            sampleUrl: typeof item.sampleUrl === "string" ? item.sampleUrl : "",
            videoKind:
              item.videoKind === "SHOOT_AND_EDIT" ||
              item.videoKind === "EDIT_ONLY"
                ? (item.videoKind as VideoOrderKind)
                : undefined,
            shootScript:
              item.shootScript && typeof item.shootScript === "object"
                ? item.shootScript
                : undefined,
            editScript:
              item.editScript && typeof item.editScript === "object"
                ? item.editScript
                : undefined,
          }))
      : undefined;

    const { task, timing } = await createExternalOrderTask({
      source: "PUBLIC_FORM",
      title,
      senderName,
      senderDepartment,
      senderContact,
      description: String(body.description ?? ""),
      rushReason: String(body.rushReason ?? ""),
      taskType: String(body.taskType ?? "MEDIA_IMAGE"),
      platform: String(body.platform ?? "Fanpage"),
      quantity: Number(body.quantity ?? 1) || 1,
      dueAt,
      projectRef: String(body.projectId ?? body.projectSlug ?? ""),
      briefUrls: rawUrls,
      sizeSpec: String(body.sizeSpec ?? ""),
      videoKind,
      briefItems: rawBriefItems,
    });

    return NextResponse.json(
      {
        ok: true,
        code: task.code,
        trackPath: buildPublicOrderTrackPath(task.code),
        ruleD7Warning: timing.warningMessage,
        task: {
          code: task.code,
          title: task.title.replace(/^\[Ngoài Team\]\s*/i, ""),
          status: task.status,
          dueAt: task.dueAt,
          isRushOrder: task.isRushOrder,
          projectName: task.project.name,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Public intake POST error:", err);
    return NextResponse.json(
      { error: "Không thể gửi yêu cầu lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  if (user.role !== "LEADER") {
    return NextResponse.json(
      { error: "Chỉ Leader mới có quyền bật/tắt cổng đặt đơn công khai." },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as { enabled?: unknown };
    const enabled = await setPublicIntakeEnabled(Boolean(body.enabled));
    return NextResponse.json({ ok: true, enabled });
  } catch {
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái cổng nhận đơn." },
      { status: 500 }
    );
  }
}
