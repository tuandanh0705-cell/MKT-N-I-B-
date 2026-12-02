import { prisma } from "@/lib/prisma";
import { evaluateOrderTiming } from "@/lib/dates";
import { createNotification } from "@/lib/notifications";
import { recordActivity } from "@/lib/activity";
import { TASK_TYPE_META, getProjectCodePrefix } from "@/lib/constants";
import {
  VIDEO_RATIO_OPTIONS,
  createEmptyMediaBriefItem,
  formatSingleBriefItemText,
  normalizeMediaBriefItems,
  type MediaBriefItem,
  type VideoOrderKind,
} from "@/lib/media-brief";
import type { Prisma, TaskType } from "@/generated/prisma/client";

export const PUBLIC_INTAKE_ENABLED_KEY = "public_intake_enabled";

export async function isPublicIntakeEnabled(): Promise<boolean> {
  const row = await prisma.appSetting.findUnique({
    where: { key: PUBLIC_INTAKE_ENABLED_KEY },
  });
  return row?.value !== "false";
}

export async function setPublicIntakeEnabled(enabled: boolean): Promise<boolean> {
  await prisma.appSetting.upsert({
    where: { key: PUBLIC_INTAKE_ENABLED_KEY },
    update: { value: enabled ? "true" : "false" },
    create: {
      key: PUBLIC_INTAKE_ENABLED_KEY,
      value: enabled ? "true" : "false",
    },
  });
  return enabled;
}

export interface ExternalBriefRowInput {
  id?: string;
  label?: string;
  ratio?: string;
  content?: string;
  mainText?: string;
  subText?: string;
  illustration?: string;
  ref?: string;
  note?: string;
  visualNote?: string;
  sampleUrl?: string;
  videoKind?: VideoOrderKind;
  shootScript?: unknown;
  editScript?: unknown;
}

export interface CreateExternalOrderInput {
  source: "PUBLIC_FORM" | "GOOGLE_FORM";
  title: string;
  senderName: string;
  senderDepartment: string;
  senderContact?: string;
  description?: string;
  rushReason?: string;
  taskType?: string;
  platform?: string;
  quantity?: number;
  dueAt?: Date | null;
  projectRef?: string;
  briefUrls?: string[];
  sizeSpec?: string;
  videoKind?: VideoOrderKind;
  briefItems?: ExternalBriefRowInput[];
  actorLeaderId?: string | null;
}

export async function createExternalOrderTask(input: CreateExternalOrderInput) {
  const title = input.title.trim().slice(0, 200);
  const senderName = (input.senderName || "Phòng ban ngoài").trim().slice(0, 120);
  const senderDepartment = (input.senderDepartment || "Phòng ban khác")
    .trim()
    .slice(0, 120);
  const senderContact = (input.senderContact || "").trim().slice(0, 160);
  const platform = (input.platform || "Fanpage").trim().slice(0, 80) || "Fanpage";
  const rawType = (input.taskType || "MEDIA_IMAGE") as TaskType;
  const taskType: TaskType = rawType in TASK_TYPE_META ? rawType : "OTHER";
  const quantity = Math.min(99, Math.max(1, Math.trunc(Number(input.quantity || 1))));
  const dueAt =
    input.dueAt && !Number.isNaN(input.dueAt.getTime()) ? input.dueAt : null;

  const timing = evaluateOrderTiming(dueAt, true);

  const requestedProjectRef = (input.projectRef || "").trim();
  let project = requestedProjectRef
    ? await prisma.project.findFirst({
        where: {
          isActive: true,
          OR: [
            { id: requestedProjectRef },
            { slug: requestedProjectRef },
            { name: { contains: requestedProjectRef, mode: "insensitive" } },
          ],
        },
      })
    : null;

  if (!project) {
    project = await prisma.project.upsert({
      where: { slug: "don-ngoai-team" },
      update: {},
      create: {
        slug: "don-ngoai-team",
        name: "Đơn Ngoài Team",
        description:
          "Tiếp nhận yêu cầu thiết kế, quay dựng, nội dung từ các phòng ban khác (quy định đặt trước tối thiểu 7 ngày).",
        channelSummary: "Cổng Đặt Đơn Ngoài Team",
        color: "#ea580c",
        kpiNote: "Đặt trước >= 7 ngày làm việc",
      },
    });
  }

  const leader = input.actorLeaderId
    ? await prisma.user.findUnique({
        where: { id: input.actorLeaderId },
        select: { id: true, name: true },
      })
    : await prisma.user.findFirst({
        where: { role: "LEADER", isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true },
      });

  if (!leader) {
    throw new Error("Hệ thống chưa có tài khoản Leader tiếp nhận đơn.");
  }

  const prefix = getProjectCodePrefix(project.slug);
  const countInProject = await prisma.task.count({
    where: { projectId: project.id },
  });
  const code = `${prefix}-EXT-${String(countInProject + 1).padStart(
    2,
    "0"
  )}-${Math.floor(10 + Math.random() * 89)}`;

  const cleanedBriefUrls = (input.briefUrls || [])
    .map((u) => u.trim())
    .filter((u) => u.length > 0 && /^https?:\/\//i.test(u))
    .slice(0, 5);

  const sizeSpec = (input.sizeSpec || "").trim().slice(0, 140);
  const rushReason = (input.rushReason || "").trim().slice(0, 500);
  const rawDescription = (input.description || "").trim().slice(0, 4000);

  const isMediaOrder = TASK_TYPE_META[taskType]?.isMediaOrderDefault ?? false;
  const isVideo = taskType === "MEDIA_VIDEO";

  let normalizedVideoItems: MediaBriefItem[] = [];
  if (isVideo && Array.isArray(input.briefItems) && input.briefItems.length > 0) {
    const rawPrepared = input.briefItems.slice(0, 20).map((row, idx) => ({
      id: String(row.id ?? "").trim() || `ext-vid-${idx + 1}`,
      ratio:
        String(row.ratio ?? "").trim().slice(0, 140) ||
        sizeSpec ||
        VIDEO_RATIO_OPTIONS[0],
      content: String(row.content ?? "").trim().slice(0, 2000),
      mainText: String(row.mainText ?? "").trim().slice(0, 1000),
      subText: String(row.subText ?? "").trim().slice(0, 1000),
      illustration: String(row.illustration ?? row.visualNote ?? "")
        .trim()
        .slice(0, 800),
      sampleUrl:
        String(row.sampleUrl ?? row.ref ?? "").trim().slice(0, 500) ||
        (idx === 0 ? cleanedBriefUrls[0] || "" : ""),
      note: String(row.note ?? "").trim().slice(0, 800),
      videoKind:
        row.videoKind === "SHOOT_AND_EDIT" || row.videoKind === "EDIT_ONLY"
          ? row.videoKind
          : input.videoKind || "SHOOT_AND_EDIT",
      shootScript: row.shootScript,
      editScript: row.editScript,
    }));
    normalizedVideoItems = normalizeMediaBriefItems(rawPrepared);
  }

  const normalizedIncomingRows =
    !isVideo && Array.isArray(input.briefItems)
      ? input.briefItems
          .slice(0, 20)
          .map((row) => ({
            label: String(row.label ?? "").trim().slice(0, 120),
            ratio: String(row.ratio ?? "").trim().slice(0, 140),
            mainText: String(row.mainText ?? "").trim().slice(0, 1000),
            subText: String(row.subText ?? "").trim().slice(0, 1000),
            illustration: String(row.illustration ?? row.visualNote ?? "")
              .trim()
              .slice(0, 800),
            ref: String(row.ref ?? row.sampleUrl ?? "").trim().slice(0, 500),
            note: String(row.note ?? "").trim().slice(0, 800),
          }))
          .filter(
            (r) =>
              r.label ||
              r.ratio ||
              r.mainText ||
              r.subText ||
              r.illustration ||
              r.ref ||
              r.note
          )
      : [];

  const effectiveQuantity = isVideo
    ? normalizedVideoItems.length > 0
      ? Math.max(quantity, normalizedVideoItems.length)
      : quantity
    : normalizedIncomingRows.length > 0
      ? Math.max(quantity, normalizedIncomingRows.length)
      : quantity;

  const sourceLabel =
    input.source === "PUBLIC_FORM"
      ? "Cổng Đặt Đơn Trực Tuyến (/order-ngoai)"
      : "Google Form Ngoài Team MKT";

  const briefRowsSummary = isVideo
    ? normalizedVideoItems.length > 0
      ? [
          `\nKịch bản & Chi tiết từng video (${normalizedVideoItems.length} video):`,
          ...normalizedVideoItems.map((it, idx) =>
            formatSingleBriefItemText(it, idx, true)
          ),
        ].join("\n")
      : null
    : normalizedIncomingRows.length > 0
      ? [
          `\nChi tiết từng ảnh / trang (${normalizedIncomingRows.length} mục):`,
          ...normalizedIncomingRows.map((row, idx) => {
            const head = `${idx + 1}. ${row.label || `Ảnh #${idx + 1}`}${
              row.ratio ? ` [${row.ratio}]` : ""
            }`;
            const parts = [
              row.mainText ? `Text chính: ${row.mainText}` : null,
              row.subText ? `Text phụ: ${row.subText}` : null,
              row.illustration ? `Hình minh họa: ${row.illustration}` : null,
              row.ref ? `Ref: ${row.ref}` : null,
              row.note ? `Note: ${row.note}` : null,
            ].filter(Boolean);
            return parts.length > 0 ? `${head}\n   ${parts.join(" • ")}` : head;
          }),
        ].join("\n")
      : null;

  const fullDesc = [
    `📋 Nguồn: ${sourceLabel}`,
    `• Người yêu cầu: ${senderName} (${senderDepartment})`,
    senderContact ? `• Liên hệ: ${senderContact}` : null,
    sizeSpec ? `• Kích thước / Quy cách chung: ${sizeSpec}` : null,
    timing.warningMessage ? `• Cảnh báo thời gian: ${timing.warningMessage}` : null,
    rushReason ? `• Lý do cần gấp: ${rushReason}` : null,
    rawDescription ? `\nYêu cầu chung / Brand guideline:\n${rawDescription}` : null,
    briefRowsSummary,
  ]
    .filter(Boolean)
    .join("\n");

  let mediaBriefItemsJson: Prisma.InputJsonValue | undefined;
  if (taskType === "MEDIA_VIDEO") {
    if (normalizedVideoItems.length > 0) {
      mediaBriefItemsJson =
        normalizedVideoItems as unknown as Prisma.InputJsonValue;
    } else {
      const itemCount = Math.min(effectiveQuantity, 12);
      const items = Array.from({ length: itemCount }, (_, idx) => {
        const base = createEmptyMediaBriefItem(
          true,
          sizeSpec || undefined,
          undefined,
          input.videoKind || "SHOOT_AND_EDIT"
        );
        if (idx === 0 && rawDescription) {
          base.content = rawDescription;
        }
        if (idx === 0 && cleanedBriefUrls[0]) {
          base.sampleUrl = cleanedBriefUrls[0];
        }
        return base;
      });
      mediaBriefItemsJson = items as unknown as Prisma.InputJsonValue;
    }
  } else if (taskType === "MEDIA_IMAGE") {
    if (normalizedIncomingRows.length > 0) {
      const items = normalizedIncomingRows.map((row, idx) => {
        const base = createEmptyMediaBriefItem(
          false,
          row.ratio || sizeSpec || undefined,
          row.note || undefined
        );
        base.mainText = row.mainText;
        base.subText = row.subText;
        base.illustration = row.illustration;
        base.content = row.label ? `[${row.label}]` : "";
        base.sampleUrl =
          row.ref || (idx === 0 ? cleanedBriefUrls[0] || "" : "");
        return base;
      });
      mediaBriefItemsJson = items as unknown as Prisma.InputJsonValue;
    } else {
      const itemCount = Math.min(effectiveQuantity, 12);
      const items = Array.from({ length: itemCount }, (_, idx) => {
        const base = createEmptyMediaBriefItem(false, sizeSpec || undefined);
        if (idx === 0 && rawDescription) {
          base.content = rawDescription;
        }
        if (idx === 0 && cleanedBriefUrls[0]) {
          base.sampleUrl = cleanedBriefUrls[0];
        }
        return base;
      });
      mediaBriefItemsJson = items as unknown as Prisma.InputJsonValue;
    }
  }

  const created = await prisma.task.create({
    data: {
      code,
      title: title.startsWith("[Ngoài Team]") ? title : `[Ngoài Team] ${title}`,
      description: fullDesc,
      platform,
      taskType,
      status: "BRIEF_REVIEW",
      priority: timing.isRushOrder ? "URGENT" : "NORMAL",
      isMediaOrder,
      quantity: effectiveQuantity,
      isRushOrder: timing.isRushOrder,
      isOutsideDepartment: true,
      externalSenderName: senderName,
      externalDepartment: senderDepartment,
      externalContact: senderContact || null,
      dueAt,
      mediaBriefItemsJson,
      projectId: project.id,
      requesterId: leader.id,
      assets:
        cleanedBriefUrls.length > 0
          ? {
              create: cleanedBriefUrls.map((url, idx) => ({
                kind: "BRIEF_REF",
                label:
                  cleanedBriefUrls.length === 1
                    ? `Tài liệu từ ${senderName}`
                    : `Tài liệu #${idx + 1} từ ${senderName}`,
                url,
                version: idx + 1,
                sortOrder: idx,
                createdById: leader.id,
              })),
            }
          : undefined,
    },
    include: {
      project: { select: { id: true, slug: true, name: true, color: true } },
    },
  });

  await recordActivity({
    entityType: "TASK",
    entityId: created.id,
    taskId: created.id,
    actorId: leader.id,
    action: "CREATE",
    summary: `Tiếp nhận đơn từ ${senderName} (${senderDepartment}) qua ${
      input.source === "PUBLIC_FORM" ? "Cổng đặt đơn /order-ngoai" : "Google Form"
    }${timing.isRushOrder ? " — CẢNH BÁO GẤP < 7 NGÀY" : ""}.`,
  });

  const allLeaders = await prisma.user.findMany({
    where: { role: "LEADER", isActive: true },
    select: { id: true },
  });

  const targetLink = `/media-orders?tab=OUTSIDE_TEAM&taskId=${created.id}`;
  for (const l of allLeaders) {
    await createNotification({
      userId: l.id,
      type: "EXTERNAL_INTAKE",
      title: `${timing.isRushOrder ? "⚡ Đơn Ngoài Team GẤP" : "📋 Đơn Ngoài Team mới"}: ${created.code}`,
      message: `${senderName} (${senderDepartment}) vừa gửi yêu cầu "${title}"${
        timing.warningMessage ? ` • ⚠️ ${timing.warningMessage}` : ""
      }.`,
      linkUrl: targetLink,
      sendEmailNow: true,
      actionLabel: "Mở Đơn Ngoài Team",
    });
  }

  return {
    task: created,
    timing,
  };
}
