import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { MAX_CHAT_CHUNK_BYTES, MAX_CHAT_VIDEO_BYTES } from "@/lib/chat-media";
import { hasValidMediaMagicBytes } from "@/lib/chat-media-server";
import { buildUploadedVideoAssetPath } from "@/lib/inline-media";

/**
 * Ghi từng mảnh nhị phân (<= 2MB/request) của Video Demo.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const indexRaw = searchParams.get("index");
  const chunkIndex =
    indexRaw !== null ? Number.parseInt(indexRaw, 10) : Number.NaN;

  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    return NextResponse.json(
      { error: "Chỉ số mảnh (index) không hợp lệ." },
      { status: 400 }
    );
  }

  const video = await prisma.uploadedVideoAsset.findUnique({
    where: { id },
    select: {
      id: true,
      uploaderId: true,
      assetLinkId: true,
      mimeType: true,
      fileName: true,
      sizeBytes: true,
      chunkCount: true,
      width: true,
      height: true,
      durationSec: true,
    },
  });

  if (!video) {
    return NextResponse.json(
      { error: "Không tìm thấy phiên tải video." },
      { status: 404 }
    );
  }

  if (video.uploaderId !== user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền ghi dữ liệu vào video này." },
      { status: 403 }
    );
  }

  if (video.assetLinkId !== null) {
    return NextResponse.json(
      { error: "Video này đã được gắn vào bài viết." },
      { status: 400 }
    );
  }

  if (chunkIndex >= video.chunkCount) {
    return NextResponse.json(
      { error: "Chỉ số mảnh vượt tổng số mảnh đã khai báo." },
      { status: 400 }
    );
  }

  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength <= 0 || bytes.byteLength > MAX_CHAT_CHUNK_BYTES) {
      return NextResponse.json(
        { error: "Kích thước mảnh video vượt quá giới hạn (3MB)." },
        { status: 400 }
      );
    }

    if (
      chunkIndex === 0 &&
      !hasValidMediaMagicBytes("VIDEO", video.mimeType, bytes)
    ) {
      await prisma.uploadedVideoAsset.delete({ where: { id } }).catch(() => {});
      return NextResponse.json(
        { error: "Nội dung tệp không khớp định dạng video hợp lệ." },
        { status: 400 }
      );
    }

    await prisma.uploadedVideoChunk.upsert({
      where: {
        videoAssetId_chunkIndex: { videoAssetId: id, chunkIndex },
      },
      create: {
        videoAssetId: id,
        chunkIndex,
        sizeBytes: bytes.byteLength,
        data: bytes,
      },
      update: {
        sizeBytes: bytes.byteLength,
        data: bytes,
      },
      select: { id: true },
    });

    const summary = await prisma.uploadedVideoChunk.aggregate({
      where: { videoAssetId: id },
      _count: { _all: true },
      _sum: { sizeBytes: true },
    });

    const uploadedChunks = summary._count._all;
    const totalUploadedBytes = summary._sum.sizeBytes ?? 0;

    if (totalUploadedBytes > MAX_CHAT_VIDEO_BYTES) {
      await prisma.uploadedVideoAsset.delete({ where: { id } }).catch(() => {});
      return NextResponse.json(
        { error: "Tổng dung lượng video vượt quá 25MB." },
        { status: 400 }
      );
    }

    const complete = uploadedChunks === video.chunkCount;
    let finalSize = video.sizeBytes;
    if (complete && totalUploadedBytes !== video.sizeBytes) {
      await prisma.uploadedVideoAsset.update({
        where: { id },
        data: { sizeBytes: totalUploadedBytes },
        select: { id: true },
      });
      finalSize = totalUploadedBytes;
    }

    return NextResponse.json({
      ok: true,
      chunkIndex,
      uploadedChunks,
      totalChunks: video.chunkCount,
      complete,
      video: complete
        ? {
            id: video.id,
            url: buildUploadedVideoAssetPath(video.id),
            mimeType: video.mimeType,
            fileName: video.fileName || "video-demo.mp4",
            sizeBytes: finalSize,
            width: video.width,
            height: video.height,
            durationSec: video.durationSec,
          }
        : null,
    });
  } catch (err) {
    console.error("Upload demo video chunk error:", err);
    return NextResponse.json(
      { error: "Lỗi khi lưu mảnh video." },
      { status: 500 }
    );
  }
}
