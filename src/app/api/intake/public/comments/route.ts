import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notifications";
import {
  buildCommentAttachmentPath,
  isDataImageUri,
} from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
import { rewriteInlineCommentAttachmentUrl } from "@/lib/task-queries";

const COMMENT_RATE_WINDOW_MS = 10 * 60 * 1000;
const COMMENT_RATE_MAX = 30;
const commentRateStore = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "local";
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entries = (commentRateStore.get(ip) || []).filter(
    (ts) => now - ts < COMMENT_RATE_WINDOW_MS
  );
  if (entries.length >= COMMENT_RATE_MAX) {
    commentRateStore.set(ip, entries);
    return false;
  }
  entries.push(now);
  commentRateStore.set(ip, entries);
  return true;
}

function serializePublicComment(
  c: {
    id: string;
    content: string;
    attachmentUrl: string | null;
    isExternal: boolean;
    externalAuthorName: string | null;
    externalDepartment: string | null;
    createdAt: Date;
    author: {
      name: string;
      role: string;
      avatarColor: string;
    };
  },
  taskCode: string,
  fallbackSenderName: string | null,
  fallbackDepartment: string | null
) {
  return {
    id: c.id,
    content: c.content,
    attachmentUrl: rewriteInlineCommentAttachmentUrl(
      c.id,
      c.attachmentUrl,
      taskCode
    ),
    isExternal: c.isExternal,
    authorName: c.isExternal
      ? c.externalAuthorName || fallbackSenderName || "Phòng ban đặt đơn"
      : c.author.name,
    authorBadge: c.isExternal
      ? c.externalDepartment || fallbackDepartment || "Phòng ban ngoài"
      : c.author.role === "LEADER"
        ? "Leader MKT"
        : "Team MKT",
    avatarColor: c.isExternal ? "#ea580c" : c.author.avatarColor,
    createdAt: c.createdAt,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = (searchParams.get("code") || "").trim();
    if (!code) {
      return NextResponse.json(
        { error: "Thiếu mã đơn tra cứu." },
        { status: 400 }
      );
    }

    const task = await prisma.task.findFirst({
      where: {
        code: { equals: code, mode: "insensitive" },
        isOutsideDepartment: true,
        deletedAt: null,
      },
      select: {
        id: true,
        code: true,
        externalSenderName: true,
        externalDepartment: true,
      },
    });

    if (!task) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng với mã này." },
        { status: 404 }
      );
    }

    const afterParam = searchParams.get("after");
    const afterDate =
      afterParam && !Number.isNaN(new Date(afterParam).getTime())
        ? new Date(afterParam)
        : null;

    const rows = await prisma.taskComment.findMany({
      where: afterDate
        ? { taskId: task.id, createdAt: { gt: afterDate } }
        : { taskId: task.id },
      orderBy: { createdAt: "asc" },
      take: afterDate ? 60 : 120,
      select: {
        id: true,
        content: true,
        attachmentUrl: true,
        isExternal: true,
        externalAuthorName: true,
        externalDepartment: true,
        createdAt: true,
        author: {
          select: {
            name: true,
            role: true,
            avatarColor: true,
          },
        },
      },
    });

    return NextResponse.json({
      incremental: Boolean(afterDate),
      comments: rows.map((c) =>
        serializePublicComment(
          c,
          task.code,
          task.externalSenderName,
          task.externalDepartment
        )
      ),
    });
  } catch (err) {
    console.error("Public order comments GET error:", err);
    return NextResponse.json(
      { error: "Không tải được trao đổi feedback." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        {
          error:
            "Bạn đang gửi tin nhắn hơi nhanh. Vui lòng chờ ít phút rồi gửi tiếp nhé.",
        },
        { status: 429 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;

    // Honeypot chống spam
    if (body.website && String(body.website).trim() !== "") {
      return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
    }

    const code = String(body.code ?? "").trim();
    const rawSender = String(body.senderName ?? "").trim().slice(0, 100);
    const content = String(body.content ?? "").trim();
    const attachmentUrl = body.attachmentUrl
      ? String(body.attachmentUrl).trim()
      : null;

    if (!code) {
      return NextResponse.json(
        { error: "Thiếu mã đơn cần gửi feedback." },
        { status: 400 }
      );
    }

    if (!content && !attachmentUrl) {
      return NextResponse.json(
        { error: "Vui lòng nhập nội dung feedback hoặc đính kèm ảnh/link." },
        { status: 400 }
      );
    }

    if (content.length > 4000) {
      return NextResponse.json(
        { error: "Nội dung feedback tối đa 4.000 ký tự." },
        { status: 400 }
      );
    }

    if (attachmentUrl) {
      const isHttpUrl = /^https?:\/\//i.test(attachmentUrl);
      const isInlineImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(
        attachmentUrl
      );
      if (!isHttpUrl && !isInlineImage) {
        return NextResponse.json(
          { error: "Đính kèm chỉ hỗ trợ ảnh tải lên hoặc liên kết http(s)." },
          { status: 400 }
        );
      }
      if (isInlineImage && attachmentUrl.length > 950_000) {
        return NextResponse.json(
          { error: "Ảnh đính kèm quá lớn (vui lòng chọn ảnh nhẹ hơn ~700KB)." },
          { status: 400 }
        );
      }
    }

    const task = await prisma.task.findFirst({
      where: {
        code: { equals: code, mode: "insensitive" },
        isOutsideDepartment: true,
        deletedAt: null,
      },
      select: {
        id: true,
        code: true,
        title: true,
        requesterId: true,
        assigneeId: true,
        assignees: { select: { userId: true } },
        externalSenderName: true,
        externalDepartment: true,
      },
    });

    if (!task) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng với mã này." },
        { status: 404 }
      );
    }

    const effectiveSender =
      rawSender || task.externalSenderName || "Phòng ban đặt đơn";
    const effectiveDepartment = task.externalDepartment || "Phòng ban ngoài";
    const isDataImage = isDataImageUri(attachmentUrl);
    const finalContent =
      content ||
      (isDataImage
        ? "🖼️ Đã gửi 1 ảnh minh họa feedback"
        : "📎 Đã gửi 1 liên kết tham khảo");

    const inlineCommentId = isDataImage ? generateInlineMediaId("cmt") : undefined;
    const created = await prisma.taskComment.create({
      data: {
        ...(inlineCommentId ? { id: inlineCommentId } : {}),
        taskId: task.id,
        authorId: task.requesterId,
        content: finalContent,
        attachmentUrl: inlineCommentId
          ? buildCommentAttachmentPath(inlineCommentId)
          : attachmentUrl,
        ...(isDataImage && attachmentUrl
          ? { inlineAttachmentData: attachmentUrl }
          : {}),
        isExternal: true,
        externalAuthorName: effectiveSender,
        externalDepartment: effectiveDepartment,
      },
      select: {
        id: true,
        content: true,
        attachmentUrl: true,
        isExternal: true,
        externalAuthorName: true,
        externalDepartment: true,
        createdAt: true,
        author: {
          select: {
            name: true,
            role: true,
            avatarColor: true,
          },
        },
      },
    });

    // Bắn thông báo + Web Push tức thì tới PIC phụ trách & toàn bộ Leader MKT
    after(async () => {
      try {
        const activeUsers = await prisma.user.findMany({
          where: { isActive: true },
          select: { id: true, role: true, departmentScope: true },
        });
        const targets = new Set<string>();
        if (task.assigneeId) targets.add(task.assigneeId);
        for (const a of task.assignees) targets.add(a.userId);
        for (const u of activeUsers) {
          if (u.role === "LEADER") targets.add(u.id);
        }

        const leaderIds = new Set(
          activeUsers.filter((u) => u.role === "LEADER").map((u) => u.id)
        );
        const mediaProdIds = new Set(
          activeUsers
            .filter(
              (u) =>
                u.role !== "LEADER" &&
                (u.departmentScope === "MEDIA_DESIGN" ||
                  u.departmentScope === "MEDIA_VIDEO")
            )
            .map((u) => u.id)
        );

        const preview =
          finalContent.length > 100
            ? `${finalContent.slice(0, 100)}...`
            : finalContent;

        await Promise.all(
          Array.from(targets).map((uid) => {
            const linkUrl = leaderIds.has(uid)
              ? `/media-orders?tab=OUTSIDE_TEAM&taskId=${task.id}&openChat=1`
              : mediaProdIds.has(uid)
                ? `/my-work?taskId=${task.id}&openChat=1`
                : `/media-orders?tab=OUTSIDE_TEAM&taskId=${task.id}&openChat=1`;

            return createNotification({
              userId: uid,
              type: "CHAT_MESSAGE",
              title: `💬 Feedback từ ${effectiveDepartment} (${task.code})`,
              message: `${effectiveSender}: ${preview}`,
              linkUrl,
              actionLabel: "Mở Chat & Feedback",
            });
          })
        );
      } catch (bgErr) {
        console.error("Background public feedback notify error:", bgErr);
      }
    });

    return NextResponse.json(
      {
        comment: serializePublicComment(
          created,
          task.code,
          task.externalSenderName,
          task.externalDepartment
        ),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Public order comments POST error:", err);
    return NextResponse.json(
      { error: "Không gửi được feedback lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
