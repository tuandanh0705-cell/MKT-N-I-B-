import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canManageProject } from "@/lib/permissions";
import { generateSeedingOpenerVariantWithGemini } from "@/lib/gemini-ai";
import {
  SEEDING_OPENER_TONES,
  buildFallbackSeedingVariation,
  type SeedingOpenerTone,
} from "@/lib/group-seeding";

const VALID_TONES = new Set<SeedingOpenerTone>(
  SEEDING_OPENER_TONES.map((t) => t.id)
);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Bạn không có quyền chỉnh sửa bài đăng Group trong dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const rawText = typeof body.text === "string" ? body.text.trim() : "";
    const rawTone = String(body.tone ?? "DISCUSSION").toUpperCase() as SeedingOpenerTone;
    const tone: SeedingOpenerTone = VALID_TONES.has(rawTone)
      ? rawTone
      : "DISCUSSION";
    const toneMeta =
      SEEDING_OPENER_TONES.find((t) => t.id === tone) ??
      SEEDING_OPENER_TONES[0];
    const groupName =
      typeof body.groupName === "string" ? body.groupName.trim().slice(0, 120) : "";
    const groupRuleNote =
      typeof body.groupRuleNote === "string"
        ? body.groupRuleNote.trim().slice(0, 240)
        : null;
    const variantIndex = Number.isFinite(Number(body.variantIndex))
      ? Math.max(0, Math.floor(Number(body.variantIndex)))
      : 0;

    if (!rawText) {
      return NextResponse.json(
        { error: "Bài viết đang trống — hãy nhập nội dung trước khi đổi mở bài." },
        { status: 400 }
      );
    }

    const aiResult = await generateSeedingOpenerVariantWithGemini({
      text: rawText,
      toneLabel: toneMeta.label,
      toneHint: toneMeta.hint,
      groupName,
      groupRuleNote,
      variantIndex,
    });

    if (aiResult) {
      return NextResponse.json({
        text: aiResult.text,
        engine: "GEMINI",
        model: aiResult.model,
        tone,
      });
    }

    const fallbackText = buildFallbackSeedingVariation(
      rawText,
      tone,
      variantIndex
    );
    return NextResponse.json({
      text: fallbackText,
      engine: "TEMPLATE",
      tone,
    });
  } catch (err) {
    console.error("Spin seeding opener error:", err);
    return NextResponse.json(
      { error: "Không tạo được biến thể mở bài lúc này." },
      { status: 500 }
    );
  }
}
