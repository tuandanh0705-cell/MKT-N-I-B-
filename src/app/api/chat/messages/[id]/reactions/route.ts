import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { aggregateMessageReactions } from "@/lib/chat";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: messageId } = await context.params;

  try {
    const body = await request.json();
    const emoji = String(body.emoji ?? "").trim();

    if (!emoji || emoji.length > 24) {
      return NextResponse.json(
        { error: "Biểu tượng cảm xúc không hợp lệ." },
        { status: 400 }
      );
    }

    const msg = await prisma.chatMessage.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        roomId: true,
        isDeleted: true,
        room: {
          select: {
            isAnonymousThread: true,
            createdById: true,
            anonymousAlias: true,
          },
        },
      },
    });

    if (!msg) {
      return NextResponse.json(
        { error: "Tin nhắn không tồn tại." },
        { status: 404 }
      );
    }

    if (msg.isDeleted) {
      return NextResponse.json(
        { error: "Không thể bày tỏ cảm xúc với tin nhắn đã thu hồi." },
        { status: 400 }
      );
    }

    const membership = await prisma.chatParticipant.findUnique({
      where: { roomId_userId: { roomId: msg.roomId, userId: user.id } },
      select: { id: true },
    });

    if (!membership) {
      return NextResponse.json(
        { error: "Bạn không thuộc phòng chat này." },
        { status: 403 }
      );
    }

    const existing = await prisma.chatMessageReaction.findUnique({
      where: {
        messageId_userId_emoji: {
          messageId,
          userId: user.id,
          emoji,
        },
      },
      select: { id: true },
    });

    let active: boolean;
    if (existing) {
      await prisma.chatMessageReaction.delete({ where: { id: existing.id } });
      active = false;
    } else {
      await prisma.chatMessageReaction.create({
        data: {
          messageId,
          userId: user.id,
          emoji,
        },
      });
      active = true;
    }

    const rawReactions = await prisma.chatMessageReaction.findMany({
      where: { messageId },
      orderBy: { createdAt: "asc" },
      select: {
        emoji: true,
        userId: true,
        user: { select: { id: true, name: true } },
      },
    });

    const serializeOpts = msg.room.isAnonymousThread
      ? {
          forceAnonymousSenderId: msg.room.createdById,
          fallbackAlias: msg.room.anonymousAlias,
        }
      : undefined;

    const reactions = aggregateMessageReactions(
      rawReactions,
      user.id,
      serializeOpts
    );

    return NextResponse.json({
      messageId,
      emoji,
      active,
      reactions,
    });
  } catch (err) {
    console.error("Toggle chat reaction error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật biểu tượng cảm xúc." },
      { status: 500 }
    );
  }
}
