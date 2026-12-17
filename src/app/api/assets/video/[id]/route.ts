import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canReadTaskAsset } from "@/lib/permissions";
import { IMMUTABLE_PRIVATE_IMAGE_CACHE } from "@/lib/inline-media-server";
import {
  MAX_CHAT_CHUNK_BYTES,
  MAX_CHAT_RANGE_WINDOW_BYTES,
} from "@/lib/chat-media";
import {
  parseHttpRangeHeader,
  sanitizeDownloadFilename,
} from "@/lib/chat-media-server";
import {
  buildPublicBlobRedirectUrl,
  isPrivateVercelBlobUrl,
  isValidVercelBlobUrl,
} from "@/lib/blob-storage";
import { buildUploadedVideoAssetPath } from "@/lib/inline-media";

/**
 * Phục vụ Video Demo đã tải lên (`UploadedVideoAsset`) chuẩn HTTP Range (`206 Partial Content`)
 * để phát trực tiếp trong Preview Facebook/Instagram/TikTok/Threads, Lightbox và Task Drawer.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã video." }, { status: 400 });
  }

  const video = await prisma.uploadedVideoAsset.findUnique({
    where: { id },
    select: {
      id: true,
      taskId: true,
      uploaderId: true,
      mimeType: true,
      fileName: true,
      chunkCount: true,
      blobUrl: true,
      chunks: {
        orderBy: { chunkIndex: "asc" },
        select: { chunkIndex: true, sizeBytes: true },
      },
    },
  });

  if (!video) {
    return NextResponse.json(
      { error: "Không tìm thấy video demo." },
      { status: 404 }
    );
  }

  let allowed = false;
  if (video.uploaderId === user.id) {
    allowed = true;
  } else {
    if (video.taskId) {
      allowed = await canReadTaskAsset(user, video.taskId);
    }
    if (!allowed) {
      // Hỗ trợ trường hợp bài viết chứa video đã được chuyển tiếp / nhân bản hoặc taskId null
      const referencingLinks = await prisma.assetLink.findMany({
        where: { url: buildUploadedVideoAssetPath(video.id) },
        select: { taskId: true },
        take: 10,
      });
      for (const link of referencingLinks) {
        if (await canReadTaskAsset(user, link.taskId)) {
          allowed = true;
          break;
        }
      }
    }
  }

  if (!allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem video demo này." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const forceDownload = searchParams.get("download") === "1";

  // Video lưu trên Vercel Blob Storage -> stream trực tiếp qua CDN (hỗ trợ HTTP Range 206 native, 0 tốn băng thông DB)
  if (video.blobUrl && isValidVercelBlobUrl(video.blobUrl)) {
    if (isPrivateVercelBlobUrl(video.blobUrl) && process.env.BLOB_READ_WRITE_TOKEN) {
      const rangeHeader = request.headers.get("range");
      const upstream = await fetch(video.blobUrl, {
        headers: {
          Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
          ...(rangeHeader ? { Range: rangeHeader } : {}),
        },
      });
      if (!upstream.ok && upstream.status !== 206) {
        return NextResponse.json(
          { error: "Không tải được video từ kho lưu trữ." },
          { status: upstream.status === 404 ? 404 : 502 }
        );
      }
      const headers = new Headers();
      headers.set("Content-Type", upstream.headers.get("content-type") || video.mimeType);
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cache-Control", IMMUTABLE_PRIVATE_IMAGE_CACHE);
      headers.set("X-Content-Type-Options", "nosniff");
      const contentLen = upstream.headers.get("content-length");
      if (contentLen) headers.set("Content-Length", contentLen);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) headers.set("Content-Range", contentRange);
      const safeName = sanitizeDownloadFilename(
        video.fileName,
        "video-demo",
        video.mimeType
      );
      const asciiName = safeName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
      headers.set(
        "Content-Disposition",
        `${forceDownload ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
      );
      return new NextResponse(upstream.body, {
        status: upstream.status,
        headers,
      });
    }

    return NextResponse.redirect(
      buildPublicBlobRedirectUrl(video.blobUrl, forceDownload),
      { status: 307 }
    );
  }

  if (video.chunks.length < video.chunkCount) {
    return NextResponse.json(
      { error: "Video đang tải lên chưa hoàn tất." },
      { status: 404 }
    );
  }

  const chunkOffsets: Array<{
    chunkIndex: number;
    start: number;
    end: number;
    sizeBytes: number;
  }> = [];
  let totalSize = 0;
  for (const c of video.chunks) {
    chunkOffsets.push({
      chunkIndex: c.chunkIndex,
      start: totalSize,
      end: totalSize + c.sizeBytes - 1,
      sizeBytes: c.sizeBytes,
    });
    totalSize += c.sizeBytes;
  }

  if (totalSize <= 0) {
    return NextResponse.json({ error: "Tệp video rỗng." }, { status: 404 });
  }

  const safeName = sanitizeDownloadFilename(
    video.fileName,
    "video-demo",
    video.mimeType
  );
  const asciiName = safeName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  const disposition = `${forceDownload ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;

  const baseHeaders: Record<string, string> = {
    "Content-Type": video.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": IMMUTABLE_PRIVATE_IMAGE_CACHE,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": disposition,
  };

  const rangeHeader = request.headers.get("range");
  const parsedRange = parseHttpRangeHeader(
    rangeHeader,
    totalSize,
    MAX_CHAT_RANGE_WINDOW_BYTES
  );

  if (parsedRange.kind === "invalid") {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${totalSize}`,
        "Accept-Ranges": "bytes",
      },
    });
  }

  if (parsedRange.kind === "range") {
    const { start, end } = parsedRange;
    const neededMeta = chunkOffsets.filter(
      (c) => c.end >= start && c.start <= end
    );
    const chunkRows = await prisma.uploadedVideoChunk.findMany({
      where: {
        videoAssetId: id,
        chunkIndex: { in: neededMeta.map((m) => m.chunkIndex) },
      },
      orderBy: { chunkIndex: "asc" },
      select: { chunkIndex: true, data: true },
    });

    const dataByIndex = new Map<number, Uint8Array>();
    for (const row of chunkRows) {
      dataByIndex.set(row.chunkIndex, row.data);
    }

    const sliceLength = end - start + 1;
    const out = new Uint8Array(sliceLength);
    let writeOffset = 0;

    for (const meta of neededMeta) {
      const chunkBytes = dataByIndex.get(meta.chunkIndex);
      if (!chunkBytes) continue;
      const localStart = Math.max(0, start - meta.start);
      const localEnd = Math.min(meta.sizeBytes - 1, end - meta.start);
      const sub = chunkBytes.subarray(localStart, localEnd + 1);
      out.set(sub, writeOffset);
      writeOffset += sub.byteLength;
    }

    return new NextResponse(out, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${totalSize}`,
        "Content-Length": String(sliceLength),
      },
    });
  }

  if (totalSize <= MAX_CHAT_CHUNK_BYTES) {
    const rows = await prisma.uploadedVideoChunk.findMany({
      where: { videoAssetId: id },
      orderBy: { chunkIndex: "asc" },
      select: { data: true },
    });
    const out = new Uint8Array(totalSize);
    let offset = 0;
    for (const r of rows) {
      out.set(r.data, offset);
      offset += r.data.byteLength;
    }
    return new NextResponse(out, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(totalSize),
      },
    });
  }

  const orderedIndexes = chunkOffsets.map((c) => c.chunkIndex);
  let cursor = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (cursor >= orderedIndexes.length) {
        controller.close();
        return;
      }
      const nextIndex = orderedIndexes[cursor];
      cursor += 1;
      const row = await prisma.uploadedVideoChunk.findUnique({
        where: {
          videoAssetId_chunkIndex: {
            videoAssetId: id,
            chunkIndex: nextIndex,
          },
        },
        select: { data: true },
      });
      if (!row) {
        controller.error(new Error("Missing video chunk"));
        return;
      }
      controller.enqueue(new Uint8Array(row.data));
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(totalSize),
    },
  });
}
