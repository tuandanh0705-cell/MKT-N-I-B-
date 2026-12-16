import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { safeDeleteBlobUrls } from "@/lib/blob-storage";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const msg = await prisma.chatMessage.findUnique({
    where: { id },
    select: {
      id: true,
      senderId: true,
      attachments: { select: { blobUrl: true } },
    },
  });

  if (!msg) {
    return NextResponse.json(
      { error: "Tin nhắn không tồn tại." },
      { status: 404 }
    );
  }

  if (msg.senderId !== user.id) {
    return NextResponse.json(
      { error: "Bạn chỉ có thể thu hồi tin nhắn do chính mình gửi." },
      { status: 403 }
    );
  }

  const candidateBlobUrls = msg.attachments
    .map((a) => a.blobUrl)
    .filter((u): u is string => Boolean(u));

  await Promise.all([
    prisma.chatMessage.update({
      where: { id },
      data: {
        isDeleted: true,
        content: "[Tin nhắn đã thu hồi]",
        attachmentUrl: null,
        inlineAttachmentData: null,
      },
      select: { id: true },
    }),
    prisma.chatMessageAttachment.deleteMany({
      where: { messageId: id },
    }),
    prisma.chatMessageReaction.deleteMany({
      where: { messageId: id },
    }),
  ]);

  if (candidateBlobUrls.length > 0) {
    after(async () => {
      try {
        const stillUsed = await prisma.chatMessageAttachment.findMany({
          where: { blobUrl: { in: candidateBlobUrls } },
          select: { blobUrl: true },
        });
        const usedSet = new Set(stillUsed.map((r) => r.blobUrl));
        await safeDeleteBlobUrls(
          candidateBlobUrls.filter((u) => !usedSet.has(u))
        );
      } catch {
        // Bỏ qua lỗi dọn nền
      }
    });
  }

  return NextResponse.json({ ok: true });
}
