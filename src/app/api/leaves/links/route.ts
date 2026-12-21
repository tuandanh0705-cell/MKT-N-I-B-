import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  SCHEDULE_LEAVE_LINKS_KEY,
  getScheduleLeaveLinks,
  normalizeExternalHttpUrl,
  normalizeScheduleLinkAccent,
  type ScheduleCustomLinkItem,
  type ScheduleLeaveLinks,
} from "@/lib/schedule-links";

const MAX_CUSTOM_LINKS = 20;

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const links = await getScheduleLeaveLinks();
  return NextResponse.json({ links });
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  if (user.role !== "LEADER") {
    return NextResponse.json(
      { error: "Chỉ Leader / Admin mới có quyền cập nhật các khung link chung của team." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const current = await getScheduleLeaveLinks();

    let nextCompOffUrl = current.compOffUrl;
    if (body.compOffUrl !== undefined) {
      const checked = normalizeExternalHttpUrl(body.compOffUrl);
      if (!checked.ok) {
        return NextResponse.json(
          { error: "Link nghỉ bù team không hợp lệ (chỉ hỗ trợ http:// hoặc https://)." },
          { status: 400 }
        );
      }
      nextCompOffUrl = checked.url;
    }

    let nextWorkScheduleUrl = current.workScheduleUrl;
    if (body.workScheduleUrl !== undefined) {
      const checked = normalizeExternalHttpUrl(body.workScheduleUrl);
      if (!checked.ok) {
        return NextResponse.json(
          {
            error:
              "Link đăng ký lịch làm việc không hợp lệ (chỉ hỗ trợ http:// hoặc https://).",
          },
          { status: 400 }
        );
      }
      nextWorkScheduleUrl = checked.url;
    }

    const nextCompOffNote =
      body.compOffNote !== undefined
        ? String(body.compOffNote ?? "").trim().slice(0, 180)
        : current.compOffNote;

    const nextWorkScheduleNote =
      body.workScheduleNote !== undefined
        ? String(body.workScheduleNote ?? "").trim().slice(0, 180)
        : current.workScheduleNote;

    let nextCustomLinks: ScheduleCustomLinkItem[] = [...current.customLinks];

    if (body.addCustomLink && typeof body.addCustomLink === "object") {
      if (nextCustomLinks.length >= MAX_CUSTOM_LINKS) {
        return NextResponse.json(
          { error: `Tối đa ${MAX_CUSTOM_LINKS} khung link tùy chỉnh.` },
          { status: 400 }
        );
      }
      const raw = body.addCustomLink as Record<string, unknown>;
      const title = String(raw.title ?? "").trim().slice(0, 80);
      if (!title) {
        return NextResponse.json(
          { error: "Vui lòng nhập tên cho khung link mới." },
          { status: 400 }
        );
      }
      const checkedUrl = normalizeExternalHttpUrl(raw.url);
      if (!checkedUrl.ok) {
        return NextResponse.json(
          { error: "Đường link không hợp lệ (chỉ hỗ trợ http:// hoặc https://)." },
          { status: 400 }
        );
      }
      const id = `lnk_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      nextCustomLinks.push({
        id,
        title,
        subtitle: String(raw.subtitle ?? "").trim().slice(0, 120),
        url: checkedUrl.url,
        note: String(raw.note ?? "").trim().slice(0, 180),
        accent: normalizeScheduleLinkAccent(raw.accent),
      });
    }

    if (body.updateCustomLink && typeof body.updateCustomLink === "object") {
      const raw = body.updateCustomLink as Record<string, unknown>;
      const targetId = String(raw.id ?? "").trim();
      const idx = nextCustomLinks.findIndex((item) => item.id === targetId);
      if (idx === -1) {
        return NextResponse.json(
          { error: "Không tìm thấy khung link cần cập nhật." },
          { status: 404 }
        );
      }
      const existing = nextCustomLinks[idx];
      const nextTitle =
        raw.title !== undefined
          ? String(raw.title ?? "").trim().slice(0, 80)
          : existing.title;
      if (!nextTitle) {
        return NextResponse.json(
          { error: "Tên khung link không được để trống." },
          { status: 400 }
        );
      }
      let nextUrl = existing.url;
      if (raw.url !== undefined) {
        const checkedUrl = normalizeExternalHttpUrl(raw.url);
        if (!checkedUrl.ok) {
          return NextResponse.json(
            { error: "Đường link không hợp lệ (chỉ hỗ trợ http:// hoặc https://)." },
            { status: 400 }
          );
        }
        nextUrl = checkedUrl.url;
      }
      nextCustomLinks[idx] = {
        ...existing,
        title: nextTitle,
        subtitle:
          raw.subtitle !== undefined
            ? String(raw.subtitle ?? "").trim().slice(0, 120)
            : existing.subtitle,
        url: nextUrl,
        note:
          raw.note !== undefined
            ? String(raw.note ?? "").trim().slice(0, 180)
            : existing.note,
        accent:
          raw.accent !== undefined
            ? normalizeScheduleLinkAccent(raw.accent)
            : existing.accent,
      };
    }

    if (typeof body.deleteCustomLinkId === "string" && body.deleteCustomLinkId.trim()) {
      const delId = body.deleteCustomLinkId.trim();
      nextCustomLinks = nextCustomLinks.filter((item) => item.id !== delId);
    }

    const nextLinks: ScheduleLeaveLinks = {
      compOffUrl: nextCompOffUrl,
      compOffNote: nextCompOffNote,
      workScheduleUrl: nextWorkScheduleUrl,
      workScheduleNote: nextWorkScheduleNote,
      customLinks: nextCustomLinks,
      updatedAt: new Date().toISOString(),
      updatedByName: user.name,
    };

    await prisma.appSetting.upsert({
      where: { key: SCHEDULE_LEAVE_LINKS_KEY },
      create: {
        key: SCHEDULE_LEAVE_LINKS_KEY,
        value: JSON.stringify(nextLinks),
      },
      update: {
        value: JSON.stringify(nextLinks),
      },
    });

    return NextResponse.json({ links: nextLinks });
  } catch (err) {
    console.error("Update schedule leave links error:", err);
    return NextResponse.json(
      { error: "Không thể lưu link Lịch nghỉ / WFH." },
      { status: 500 }
    );
  }
}
