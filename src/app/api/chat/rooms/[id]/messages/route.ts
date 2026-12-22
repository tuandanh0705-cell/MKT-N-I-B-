import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  ANONYMOUS_ALIASES,
  CHAT_MESSAGE_SELECT,
  findOrCreateAnonymousDirectRoom,
  getRecentRoomReactionsMap,
  markChatRoomAsRead,
  serializeChatMessage,
  serializeChatRoomForViewer,
} from "@/lib/chat";
import { createNotification } from "@/lib/notifications";
import { isBuiltInStickerUrl } from "@/lib/chat-stickers";
import {
  buildChatMessageAttachmentPath,
  isCustomStickerImagePath,
  isDataImageUri,
} from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
import {
  MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
  MAX_CHAT_VIDEOS_PER_MESSAGE,
  summarizeAttachmentsLabel,
} from "@/lib/chat-media";
import { hasMentionAll } from "@/lib/mentions";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const participant = await prisma.chatParticipant.findUnique({
    where: { roomId_userId: { roomId: id, userId: user.id } },
    select: {
      id: true,
      lastReadAt: true,
      room: {
        select: {
          isAnonymousThread: true,
          createdById: true,
          anonymousAlias: true,
        },
      },
    },
  });

  if (!participant) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập phòng chat này." },
      { status: 403 }
    );
  }

  const msgSerializeOpts = participant.room.isAnonymousThread
    ? {
        forceAnonymousSenderId: participant.room.createdById,
        fallbackAlias: participant.room.anonymousAlias,
      }
    : undefined;

  const { searchParams } = new URL(request.url);
  const markRead = searchParams.get("peek") !== "1";
  const forceMarkRead = searchParams.get("markRead") === "1";
  const includeReactionsParam = searchParams.get("includeReactions");
  const shouldIncludeReactions =
    includeReactionsParam === null || includeReactionsParam === "1";
  const afterParam = searchParams.get("after");
  const afterDate =
    afterParam && !Number.isNaN(new Date(afterParam).getTime())
      ? new Date(afterParam)
      : null;

  if (afterDate) {
    // Polling tăng tốc: lấy tin mới sau mốc `after` + ID tin thu hồi (+ cảm xúc khi client yêu cầu đồng bộ)
    const [newMessagesRaw, deletedRows, reactionsByMessageId] = await Promise.all([
      prisma.chatMessage.findMany({
        where: { roomId: id, createdAt: { gt: afterDate } },
        orderBy: { createdAt: "asc" },
        take: 60,
        select: CHAT_MESSAGE_SELECT,
      }),
      prisma.chatMessage.findMany({
        where: { roomId: id, isDeleted: true },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { id: true },
      }),
      shouldIncludeReactions
        ? getRecentRoomReactionsMap(id, user.id, msgSerializeOpts)
        : Promise.resolve(null),
    ]);

    // Quan trọng: nếu client đã có tin mới nhất từ SSR/cache (`newMessagesRaw.length === 0`)
    // nhưng `lastReadAt` trong DB vẫn đứng sau mốc `afterDate` hoặc client yêu cầu `markRead=1`,
    // bắt buộc cập nhật `lastReadAt` trong DB để F5 không bị hiện lại chưa đọc!
    const hasUnreadBeforeAfter =
      afterDate.getTime() > participant.lastReadAt.getTime();
    if (
      markRead &&
      (forceMarkRead || newMessagesRaw.length > 0 || hasUnreadBeforeAfter)
    ) {
      await markChatRoomAsRead(id, user.id);
    }

    return NextResponse.json({
      incremental: true,
      messages: newMessagesRaw.map((m) =>
        serializeChatMessage(m, user.id, msgSerializeOpts)
      ),
      deletedIds: deletedRows.map((d) => d.id),
      ...(reactionsByMessageId ? { reactionsByMessageId } : {}),
    });
  }

  // Tải lần đầu / mở phòng: lấy 80 tin mới nhất theo thứ tự thời gian tăng dần
  const [messagesDesc] = await Promise.all([
    prisma.chatMessage.findMany({
      where: { roomId: id },
      orderBy: { createdAt: "desc" },
      take: 80,
      select: CHAT_MESSAGE_SELECT,
    }),
    markRead ? markChatRoomAsRead(id, user.id) : Promise.resolve(null),
  ]);

  const messagesRaw = messagesDesc.reverse();

  return NextResponse.json({
    incremental: false,
    messages: messagesRaw.map((m) =>
      serializeChatMessage(m, user.id, msgSerializeOpts)
    ),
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

  const { id } = await context.params;
  const room = await prisma.chatRoom.findUnique({
    where: { id },
    include: {
      participants: {
        include: {
          user: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!room) {
    return NextResponse.json(
      { error: "Phòng chat không tồn tại." },
      { status: 404 }
    );
  }

  const isMember = room.participants.some((p) => p.userId === user.id);
  if (!isMember) {
    return NextResponse.json(
      { error: "Bạn không có quyền gửi tin vào phòng này." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const content = String(body.content ?? "").trim();
    const attachmentUrl = body.attachmentUrl
      ? String(body.attachmentUrl).trim()
      : null;
    const rawAttachmentIds: string[] = Array.isArray(body.attachmentIds)
      ? Array.from(
          new Set(
            body.attachmentIds
              .map((v: unknown) => String(v ?? "").trim())
              .filter(Boolean)
          )
        )
      : [];

    if (!content && !attachmentUrl && rawAttachmentIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng nhập nội dung tin nhắn hoặc chọn ảnh/video." },
        { status: 400 }
      );
    }

    if (rawAttachmentIds.length > MAX_CHAT_ATTACHMENTS_PER_MESSAGE) {
      return NextResponse.json(
        {
          error: `Chỉ có thể gửi tối đa ${MAX_CHAT_ATTACHMENTS_PER_MESSAGE} ảnh/video trong một tin nhắn.`,
        },
        { status: 400 }
      );
    }

    const orderedPendingAttachments: Array<{
      id: string;
      kind: "IMAGE" | "VIDEO" | "FILE";
      fileName: string | null;
    }> = [];
    if (rawAttachmentIds.length > 0) {
      const found = await prisma.chatMessageAttachment.findMany({
        where: {
          id: { in: rawAttachmentIds },
          roomId: id,
          uploaderId: user.id,
          messageId: null,
        },
        select: {
          id: true,
          kind: true,
          fileName: true,
          chunkCount: true,
          _count: { select: { chunks: true } },
        },
      });
      if (found.length !== rawAttachmentIds.length) {
        return NextResponse.json(
          {
            error:
              "Một số tệp đính kèm không hợp lệ hoặc đã được gửi trước đó.",
          },
          { status: 400 }
        );
      }
      const byId = new Map(found.map((a) => [a.id, a]));
      let videoCount = 0;
      for (const attId of rawAttachmentIds) {
        const item = byId.get(attId);
        if (!item || item._count.chunks < item.chunkCount) {
          return NextResponse.json(
            {
              error:
                "Tệp đính kèm đang tải lên chưa hoàn tất. Vui lòng thử gửi lại.",
            },
            { status: 400 }
          );
        }
        if (item.kind === "VIDEO") videoCount += 1;
        orderedPendingAttachments.push({
          id: item.id,
          kind: item.kind,
          fileName: item.fileName,
        });
      }
      if (videoCount > MAX_CHAT_VIDEOS_PER_MESSAGE) {
        return NextResponse.json(
          {
            error: `Mỗi tin nhắn chỉ hỗ trợ tối đa ${MAX_CHAT_VIDEOS_PER_MESSAGE} video.`,
          },
          { status: 400 }
        );
      }
    }

    if (content.length > 4000) {
      return NextResponse.json(
        { error: "Tin nhắn tối đa 4.000 ký tự." },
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

    const isInitiatorOfAnonymousThread =
      room.isAnonymousThread && room.createdById === user.id;

    // Nếu người khởi tạo luồng ẩn danh 1-1 gửi tin -> BẮT BUỘC luôn ẩn danh để không bao giờ lộ tên thật
    const wantAnonymous = isInitiatorOfAnonymousThread
      ? true
      : Boolean(body.isAnonymous);

    if (wantAnonymous && !room.allowAnonymous) {
      return NextResponse.json(
        { error: "Nhóm chat này đang tắt chế độ nhắn ẩn danh." },
        { status: 400 }
      );
    }

    const requestedAlias = body.anonymousAlias
      ? String(body.anonymousAlias).trim().slice(0, 40)
      : "";
    const resolvedAlias = wantAnonymous
      ? requestedAlias ||
        (isInitiatorOfAnonymousThread ? room.anonymousAlias : null) ||
        ANONYMOUS_ALIASES[
          Math.floor(Math.random() * ANONYMOUS_ALIASES.length)
        ]
      : null;

    const isDataImage = isDataImageUri(attachmentUrl);
    const hasUploadedMedia = orderedPendingAttachments.length > 0;
    const finalContent =
      content ||
      (hasUploadedMedia
        ? ""
        : isDataImage
          ? "🖼️ Đã gửi 1 hình ảnh"
          : "📎 Đã gửi 1 liên kết tài liệu");

    const buildNotificationPreview = (msgContent: string) => {
      const mediaSummary = hasUploadedMedia
        ? summarizeAttachmentsLabel(orderedPendingAttachments)
        : "";
      const raw = msgContent
        ? mediaSummary
          ? `${mediaSummary} — ${msgContent}`
          : msgContent
        : mediaSummary || "📎 Đính kèm";
      return raw.length > 90 ? raw.slice(0, 90) + "..." : raw;
    };

    const buildInlineAttachmentFields = () => {
      if (isDataImage && attachmentUrl) {
        const inlineMsgId = generateInlineMediaId("msg");
        return {
          id: inlineMsgId,
          attachmentUrl: buildChatMessageAttachmentPath(inlineMsgId),
          inlineAttachmentData: attachmentUrl,
        };
      }
      return {
        attachmentUrl,
      };
    };

    const createMessageWithAttachments = async (
      targetRoomId: string,
      data: {
        content: string;
        isAnonymous: boolean;
        anonymousAlias: string | null;
        replyToId?: string | null;
      }
    ) => {
      const inlineFields = buildInlineAttachmentFields();
      if (!hasUploadedMedia) {
        return prisma.chatMessage.create({
          data: {
            ...inlineFields,
            roomId: targetRoomId,
            senderId: user.id,
            content: data.content,
            isAnonymous: data.isAnonymous,
            anonymousAlias: data.anonymousAlias,
            replyToId: data.replyToId ?? null,
          },
          select: CHAT_MESSAGE_SELECT,
        });
      }

      return prisma.$transaction(async (tx) => {
        const msg = await tx.chatMessage.create({
          data: {
            ...inlineFields,
            roomId: targetRoomId,
            senderId: user.id,
            content: data.content,
            isAnonymous: data.isAnonymous,
            anonymousAlias: data.anonymousAlias,
            replyToId: data.replyToId ?? null,
          },
          select: { id: true },
        });

        await Promise.all(
          orderedPendingAttachments.map((att, idx) =>
            tx.chatMessageAttachment.update({
              where: { id: att.id },
              data: {
                messageId: msg.id,
                roomId: targetRoomId,
                sortOrder: idx,
              },
            })
          )
        );

        return tx.chatMessage.findUniqueOrThrow({
          where: { id: msg.id },
          select: CHAT_MESSAGE_SELECT,
        });
      });
    };

    // TRƯỜNG HỢP QUAN TRỌNG: Gửi ẩn danh trong phòng 1-1 có tên thật -> TỰ ĐỘNG TÁCH SANG PHÒNG ẨN DANH RIÊNG BIỆT!
    // Tuyệt đối KHÔNG ghi tin ẩn danh vào cuộc hội thoại có tên thật giữa 2 người.
    if (room.type === "DIRECT" && !room.isAnonymousThread && wantAnonymous) {
      const peer = room.participants.find((p) => p.userId !== user.id);
      if (!peer) {
        return NextResponse.json(
          { error: "Không xác định được người nhận tin nhắn ẩn danh." },
          { status: 400 }
        );
      }

      const { room: secretRoom } = await findOrCreateAnonymousDirectRoom(
        user.id,
        peer.userId,
        resolvedAlias
      );

      const created = await createMessageWithAttachments(secretRoom.id, {
        content: finalContent,
        isAnonymous: true,
        anonymousAlias: resolvedAlias,
      });

      await Promise.all([
        prisma.chatRoom.update({
          where: { id: secretRoom.id },
          data: {
            lastMessageAt: created.createdAt,
            anonymousAlias: resolvedAlias || secretRoom.anonymousAlias,
          },
        }),
        markChatRoomAsRead(secretRoom.id, user.id),
      ]);

      const previewText = buildNotificationPreview(created.content);

      after(async () => {
        try {
          await createNotification({
            userId: peer.userId,
            type: "CHAT_MESSAGE",
            title: `🕵️ Tin nhắn ẩn danh mới (${resolvedAlias})`,
            message: previewText,
            linkUrl: `/chat?room=${secretRoom.id}`,
          });
        } catch (bgErr) {
          console.error("Background anonymous chat notify error:", bgErr);
        }
      });

      const serializedMessage = serializeChatMessage(created, user.id, {
        forceAnonymousSenderId: user.id,
        fallbackAlias: resolvedAlias,
      });

      const serializedSecretRoom = serializeChatRoomForViewer(
        {
          ...secretRoom,
          anonymousAlias: resolvedAlias || secretRoom.anonymousAlias,
          lastMessageAt: created.createdAt,
          messages: [created],
        },
        user.id,
        0
      );

      return NextResponse.json(
        {
          message: serializedMessage,
          redirectedRoom: serializedSecretRoom,
        },
        { status: 201 }
      );
    }

    let validReplyToId: string | null = null;
    let replyTargetSenderId: string | null = null;
    if (body.replyToId) {
      const targetMsg = await prisma.chatMessage.findFirst({
        where: { id: String(body.replyToId), roomId: id },
        select: { id: true, senderId: true },
      });
      if (targetMsg) {
        validReplyToId = targetMsg.id;
        replyTargetSenderId = targetMsg.senderId;
      }
    }

    // Các trường hợp còn lại: Group chat, 1-1 công khai, hoặc đang chat trực tiếp trong phòng ẩn danh 1-1
    const created = await createMessageWithAttachments(id, {
      content: finalContent,
      isAnonymous: wantAnonymous,
      anonymousAlias: resolvedAlias,
      replyToId: validReplyToId,
    });

    await Promise.all([
      prisma.chatRoom.update({
        where: { id },
        data: {
          lastMessageAt: created.createdAt,
          ...(isInitiatorOfAnonymousThread && resolvedAlias
            ? { anonymousAlias: resolvedAlias }
            : {}),
        },
      }),
      markChatRoomAsRead(id, user.id),
    ]);

    // Đẩy thông báo & Web Push chạy nền sau khi đã trả response về cho người gửi (giảm độ trễ 1-3 giây)
    const previewText = buildNotificationPreview(created.content);

    after(async () => {
      try {
        if (room.type === "DIRECT") {
          const peer = room.participants.find((p) => p.userId !== user.id);
          if (peer) {
            const notifTitle = room.isAnonymousThread
              ? isInitiatorOfAnonymousThread
                ? `🕵️ Tin nhắn ẩn danh mới (${resolvedAlias})`
                : wantAnonymous
                  ? `🕵️ Phản hồi ẩn danh mới (${resolvedAlias})`
                  : `💬 ${user.name} vừa phản hồi tin nhắn ẩn danh của bạn`
              : wantAnonymous
                ? `🕵️ Tin nhắn ẩn danh mới (${resolvedAlias})`
                : `💬 ${user.name} vừa nhắn tin cho bạn`;

            await createNotification({
              userId: peer.userId,
              type: "CHAT_MESSAGE",
              title: notifTitle,
              message: previewText,
              linkUrl: `/chat?room=${id}`,
            });
          }
        } else {
          const notifiedUserIds = new Set<string>();
          if (content.includes("@")) {
            const taggedAll = hasMentionAll(content);
            const lower = content.toLowerCase();
            const mentioned = taggedAll
              ? room.participants.filter((p) => p.userId !== user.id)
              : room.participants.filter(
                  (p) =>
                    p.userId !== user.id &&
                    lower.includes(`@${p.user.name.toLowerCase()}`)
                );
            for (const target of mentioned) notifiedUserIds.add(target.userId);
            await Promise.all(
              mentioned.map((target) =>
                createNotification({
                  userId: target.userId,
                  type: "CHAT_MESSAGE",
                  title: taggedAll
                    ? wantAnonymous
                      ? `📢 ${resolvedAlias} đã @all mọi người trong ${room.name || "nhóm chat"}`
                      : `📢 ${user.name} đã @all mọi người trong ${room.name || "nhóm chat"}`
                    : wantAnonymous
                      ? `🕵️ ${resolvedAlias} đã nhắc đến bạn trong ${room.name || "nhóm chat"}`
                      : `📢 ${user.name} đã @tag bạn trong ${room.name || "nhóm chat"}`,
                  message: previewText,
                  linkUrl: `/chat?room=${id}`,
                })
              )
            );
          }

          if (
            replyTargetSenderId &&
            replyTargetSenderId !== user.id &&
            !notifiedUserIds.has(replyTargetSenderId)
          ) {
            await createNotification({
              userId: replyTargetSenderId,
              type: "CHAT_MESSAGE",
              title: wantAnonymous
                ? `🕵️ ${resolvedAlias} đã trả lời tin nhắn của bạn trong ${room.name || "nhóm chat"}`
                : `↩️ ${user.name} đã trả lời tin nhắn của bạn trong ${room.name || "nhóm chat"}`,
              message: previewText,
              linkUrl: `/chat?room=${id}`,
            });
          }
        }
      } catch (bgErr) {
        console.error("Background chat notify error:", bgErr);
      }
    });

    return NextResponse.json(
      {
        message: serializeChatMessage(
          created,
          user.id,
          room.isAnonymousThread
            ? {
                forceAnonymousSenderId: room.createdById,
                fallbackAlias: resolvedAlias || room.anonymousAlias,
              }
            : undefined
        ),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Send chat message error:", err);
    return NextResponse.json(
      { error: "Không thể gửi tin nhắn." },
      { status: 500 }
    );
  }
}
