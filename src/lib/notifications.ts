import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendMktEmail } from "@/lib/mailer";
import { sendWebPushToUser } from "@/lib/webpush";
import type { NotificationType } from "@/generated/prisma/client";

interface NotifyOptions {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkUrl?: string;
  sendEmailNow?: boolean;
  sendPushNow?: boolean;
  actionLabel?: string;
}

/**
 * Tạo thông báo trong Web App (ghi DB ngay để chuông & badge đồng bộ tức thì),
 * đồng thời đẩy Web Push PWA + Gmail song song trong nền qua `after()` để không chặn thời gian phản hồi API.
 */
export async function createNotification({
  userId,
  type,
  title,
  message,
  linkUrl,
  sendEmailNow = false,
  sendPushNow = true,
  actionLabel = "Mở xem chi tiết",
}: NotifyOptions) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, isActive: true },
  });

  if (!user || !user.isActive) return null;

  const created = await prisma.notification.create({
    data: {
      userId: user.id,
      type,
      title,
      message,
      linkUrl,
      emailSent: false,
    },
  });

  if (!sendPushNow && !sendEmailNow) {
    return created;
  }

  const deliverExternal = async () => {
    const jobs: Array<Promise<unknown>> = [];

    if (sendPushNow) {
      jobs.push(
        sendWebPushToUser(user.id, {
          title: `[MKT Hub] ${title}`,
          body: message,
          url: linkUrl || "/",
          tag: `mkt-notif-${created.id}`,
        })
      );
    }

    if (sendEmailNow) {
      jobs.push(
        (async () => {
          const mailRes = await sendMktEmail({
            to: user.email,
            subject: `[MKT Hub] ${title}`,
            title,
            bodyLines: [`Xin chào ${user.name},`, message],
            actionLabel,
            actionUrl: linkUrl || "/",
          });
          const emailSent = mailRes.sent;
          const emailError = mailRes.error ?? null;
          if (emailSent || emailError) {
            await prisma.notification.update({
              where: { id: created.id },
              data: { emailSent, emailError },
            });
          }
        })()
      );
    }

    await Promise.allSettled(jobs);
  };

  try {
    after(deliverExternal);
  } catch {
    await deliverExternal();
  }

  return created;
}
