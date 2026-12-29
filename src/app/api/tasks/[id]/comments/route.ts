import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { buildTaskAppUrl } from "@/lib/constants";
import { hasMentionAll } from "@/lib/mentions";
import { canAccessTask } from "@/lib/permissions";
import { createNotification } from "@/lib/notifications";
import { getRound1ReviewerIds } from "@/lib/workflow";
import { isBuiltInStickerUrl } from "@/lib/chat-stickers";
import {
  buildCommentAttachmentPath,
  isCustomStickerImagePath,
  isDataImageUri,
} from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
import {
  TASK_COMMENT_LIGHT_SELECT,
  rewriteInlineCommentAttachmentUrl,
} from "@/lib/task-queries";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: taskId } = await context.params;
  const allowed = await canAccessTask(user, taskId);
  if (!allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem trao đổi trên công việc này." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const afterParam = searchParams.get("after");
  const afterDate =
    afterParam && !Number.isNaN(new Date(afterParam).getTime())
      ? new Date(afterParam)
      : null;

  const rawComments = await prisma.taskComment.findMany({
    where: afterDate ? { taskId, createdAt: { gt: afterDate } } : { taskId },
    orderBy: { createdAt: "asc" },
    take: afterDate ? 60 : 120,
    select: TASK_COMMENT_LIGHT_SELECT,
  });

  const comments = rawComments.map((c) => ({
    ...c,
    attachmentUrl: rewriteInlineCommentAttachmentUrl(c.id, c.attachmentUrl),
  }));

  return NextResponse.json({
    incremental: Boolean(afterDate),
    comments,
    viewer: {
      id: user.id,
      name: user.name,
      role: user.role,
      avatarColor: user.avatarColor,
      pirateCharacter: user.pirateCharacter,
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: taskId } = await context.params;
  const allowed = await canAccessTask(user, taskId);
  if (!allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền bình luận trên công việc này." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const content = String(body.content ?? "").trim();
    const attachmentUrl = body.attachmentUrl
      ? String(body.attachmentUrl).trim()
      : null;

    if (!content && !attachmentUrl) {
      return NextResponse.json(
        { error: "Nội dung feedback không được để trống." },
        { status: 400 }
      );
    }

    if (content.length > 4000) {
      return NextResponse.json(
        { error: "Nội dung trao đổi tối đa 4.000 ký tự." },
        { status: 400 }
      );
    }

    if (attachmentUrl) {
      const isHttpUrl = /^https?:\/\//i.test(attachmentUrl);
      const isInlineImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(
        attachmentUrl
      );
      const isBuiltInSticker = isBuiltInStickerUrl(attachmentUrl);
      const isCustomSticker = isCustomStickerImagePath(attachmentUrl);
      if (!isHttpUrl && !isInlineImage && !isBuiltInSticker && !isCustomSticker) {
        return NextResponse.json(
          { error: "Đính kèm chỉ hỗ trợ link http(s), ảnh tải lên hoặc sticker." },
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

    const qcFlags: string[] = Array.isArray(body.qcFlags) ? body.qcFlags : [];
    const isDataImage = isDataImageUri(attachmentUrl);
    const finalContent =
      content ||
      (isDataImage
        ? "🖼️ Đã gửi 1 ảnh minh họa feedback"
        : "📎 Đã gửi 1 liên kết tham khảo");

    const inlineCommentId = isDataImage ? generateInlineMediaId("cmt") : undefined;
    const comment = await prisma.taskComment.create({
      data: {
        ...(inlineCommentId ? { id: inlineCommentId } : {}),
        taskId,
        authorId: user.id,
        content: finalContent,
        attachmentUrl: inlineCommentId
          ? buildCommentAttachmentPath(inlineCommentId)
          : attachmentUrl,
        ...(isDataImage && attachmentUrl
          ? { inlineAttachmentData: attachmentUrl }
          : {}),
        qcFlagsJson: qcFlags.length > 0 ? qcFlags : undefined,
      },
      select: TASK_COMMENT_LIGHT_SELECT,
    });

    // Ghi thông báo DB trực tiếp (đảm bảo không bao giờ rơi thông báo trên serverless; Email/WebPush vẫn chạy nền qua after() trong createNotification)
    try {
      const [task, priorCommenters, activeUsers] = await Promise.all([
        prisma.task.findUnique({
          where: { id: taskId },
          select: {
            code: true,
            title: true,
            status: true,
            taskType: true,
            isMediaOrder: true,
            assigneeId: true,
            assignees: { select: { userId: true } },
            requesterId: true,
            requester: { select: { id: true, role: true } },
            reviewerId: true,
            project: { select: { slug: true } },
            parentTask: {
              select: {
                id: true,
                assigneeId: true,
                requesterId: true,
                reviewerId: true,
                assignees: { select: { userId: true } },
              },
            },
            childTasks: {
              where: {
                deletedAt: null,
                OR: [
                  { isMediaOrder: true },
                  { taskType: { in: ["MEDIA_IMAGE", "MEDIA_VIDEO"] } },
                ],
              },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                code: true,
                title: true,
                assigneeId: true,
                assignees: { select: { userId: true } },
              },
            },
          },
        }),
        prisma.taskComment.findMany({
          where: { taskId },
          distinct: ["authorId"],
          select: { authorId: true },
        }),
        prisma.user.findMany({
          where: { isActive: true },
          select: { id: true, name: true, role: true, departmentScope: true },
        }),
      ]);

      if (task) {
        const directAssigneeIds = new Set<string>(
          [
            task.assigneeId,
            ...task.assignees.map((a) => a.userId),
          ].filter((uid): uid is string => Boolean(uid))
        );
        const childTaskByMediaUid = new Map<
          string,
          { id: string; code: string; title: string }
        >();
        for (const child of task.childTasks) {
          const childAssignees = [
            child.assigneeId,
            ...child.assignees.map((a) => a.userId),
          ].filter((uid): uid is string => Boolean(uid));
          for (const uid of childAssignees) {
            if (!childTaskByMediaUid.has(uid)) {
              childTaskByMediaUid.set(uid, {
                id: child.id,
                code: child.code,
                title: child.title,
              });
            }
          }
        }

        const round1ReviewerIds = getRound1ReviewerIds(task);
        const targets = new Set<string>();
        for (const uid of [
          ...directAssigneeIds,
          task.requesterId,
          task.reviewerId,
          task.parentTask?.reviewerId,
          ...round1ReviewerIds,
          ...childTaskByMediaUid.keys(),
          ...priorCommenters.map((c) => c.authorId),
        ]) {
          if (uid && uid !== user.id) targets.add(uid);
        }

        // Nếu Member phản hồi trên bài đang chờ duyệt / cần sửa -> báo luôn cho Leader
        if (
          user.role !== "LEADER" &&
          (task.status === "WAITING_APPROVAL" ||
            task.status === "BRIEF_REVIEW" ||
            task.status === "REVISION_NEEDED")
        ) {
          for (const u of activeUsers) {
            if (u.role === "LEADER" && u.id !== user.id) {
              targets.add(u.id);
            }
          }
        }

        // Hỗ trợ @tag thành viên hoặc @all toàn team trực tiếp trong feedback
        const taggedAll = hasMentionAll(finalContent);
        if (finalContent.includes("@")) {
          const lower = finalContent.toLowerCase();
          for (const u of activeUsers) {
            if (
              u.id !== user.id &&
              (taggedAll || lower.includes(`@${u.name.toLowerCase()}`))
            ) {
              targets.add(u.id);
            }
          }
        }

        const preview =
          finalContent.length > 100
            ? finalContent.slice(0, 100) + "..."
            : finalContent;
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

        await Promise.allSettled(
          Array.from(targets).map((tid) => {
            const linkedChild = !directAssigneeIds.has(tid)
              ? childTaskByMediaUid.get(tid)
              : undefined;

            const linkUrl = linkedChild
              ? `/my-work?taskId=${linkedChild.id}&openChat=1`
              : leaderIds.has(tid) &&
                  (task.status === "WAITING_APPROVAL" ||
                    task.status === "BRIEF_REVIEW" ||
                    task.status === "REVISION_NEEDED")
                ? `/outputs?taskId=${taskId}`
                : mediaProdIds.has(tid)
                  ? `/my-work?taskId=${taskId}&openChat=1`
                  : buildTaskAppUrl(taskId, task.project.slug, {
                      openChat: true,
                    });

            const notifTitle = taggedAll
              ? `📢 ${user.name} đã @all trên ${task.code}`
              : linkedChild
                ? `💬 Feedback mới trên ${task.code} (đơn ${linkedChild.code})`
                : `💬 Feedback mới trên ${task.code}`;

            return createNotification({
              userId: tid,
              type: "CHAT_MESSAGE",
              title: notifTitle,
              message: `${user.name}: ${preview}`,
              linkUrl,
              actionLabel: "Mở task & phản hồi",
            });
          })
        );
      }
    } catch (bgErr) {
      console.error("Task comment notify error:", bgErr);
    }

    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    console.error("Create task comment error:", err);
    return NextResponse.json(
      { error: "Không thể gửi bình luận." },
      { status: 500 }
    );
  }
}
