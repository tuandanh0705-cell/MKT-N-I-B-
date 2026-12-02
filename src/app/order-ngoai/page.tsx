import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { isPublicIntakeEnabled } from "@/lib/external-order-server";
import { PublicExternalOrderPortal } from "@/components/public-external-order-portal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Đặt Order Marketing — Meta Ecom MKT Hub",
  description:
    "Cổng gửi yêu cầu thiết kế ảnh, quay dựng video, bài viết truyền thông và tra cứu tiến độ đơn dành cho các phòng ban khác.",
};

export default async function PublicExternalOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; tab?: string }>;
}) {
  const [params, enabled, projects] = await Promise.all([
    searchParams,
    isPublicIntakeEnabled(),
    prisma.project.findMany({
      where: { isActive: true, slug: { not: "don-ngoai-team" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, slug: true, name: true, color: true },
    }),
  ]);

  return (
    <PublicExternalOrderPortal
      initialEnabled={enabled}
      projects={projects}
      initialTrackCode={params.code?.trim() || ""}
      initialTab={
        params.code?.trim() || params.tab === "track" ? "TRACK" : "SUBMIT"
      }
    />
  );
}
