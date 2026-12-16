import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { IMMUTABLE_PRIVATE_IMAGE_CACHE } from "@/lib/inline-media-server";
import {
  MAX_CHAT_CHUNK_BYTES,
  MAX_CHAT_RANGE_WINDOW_BYTES,
} from "@/lib/chat-media";
import {
  buildPublicBlobRedirectUrl,
  isPrivateVercelBlobUrl,
  isValidVercelBlobUrl,
} from "@/lib/blob-storage";
import {
  parseHttpRangeHeader,
  sanitizeDownloadFilename,
} from "@/lib/chat-media-server";

/**
 * Phục vụ ảnh & video đính kèm trong Chat nội bộ (`ChatMessageAttachment`)
 * hỗ trợ đầy đủ HTTP Range (`206 Partial Content`) cho trình phát `<video>`
 * và streaming tuần tự cho tải xuống tệp lớn (an toàn trên Vercel & tiết kiệm băng thông Neon).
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
    return NextResponse.json({ error: "Thiếu mã tệp đính kèm." }, { status: 400 });
  }

  const attachment = await prisma.chatMessageAttachment.findUnique({
    where: { id },
    select: {
      id: true,
      roomId: true,
      messageId: true,
      uploaderId: true,
      kind: true,
      mimeType: true,
      fileName: true,
      chunkCount: true,
      blobUrl: true,
      message: {
        select: { isDeleted: true },
      },
      chunks: {
        orderBy: { chunkIndex: "asc" },
        select: {
          chunkIndex: true,
          sizeBytes: true,
        },
      },
    },
  });

  if (!attachment || attachment.message?.isDeleted) {
    return NextResponse.json(
      { error: "Không tìm thấy tệp hoặc tin nhắn đã thu hồi." },
      { status: 404 }
    );
  }

  if (attachment.messageId === null && attachment.uploaderId !== user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập tệp này." },
      { status: 403 }
    );
  }

  const membership = await prisma.chatParticipant.findUnique({
    where: { roomId_userId: { roomId: attachment.roomId, userId: user.id } },
    select: { id: true },
  });

  if (!membership) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập tệp trong phòng chat này." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const forceDownload = searchParams.get("download") === "1";
  const isInlineSafeFile =
    attachment.mimeType === "application/pdf" ||
    attachment.mimeType.startsWith("audio/");
  const shouldForceAttachment =
    forceDownload || (attachment.kind === "FILE" && !isInlineSafeFile);

  // Tệp lưu trên Vercel Blob Storage -> stream trực tiếp qua CDN (HTTP Range 206 native, 0 tốn băng thông DB)
  if (attachment.blobUrl && isValidVercelBlobUrl(attachment.blobUrl)) {
    if (
      isPrivateVercelBlobUrl(attachment.blobUrl) &&
      process.env.BLOB_READ_WRITE_TOKEN
    ) {
      const rangeHeader = request.headers.get("range");
      const upstream = await fetch(attachment.blobUrl, {
        headers: {
          Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
          ...(rangeHeader ? { Range: rangeHeader } : {}),
        },
      });
      if (!upstream.ok && upstream.status !== 206) {
        return NextResponse.json(
          { error: "Không tải được tệp từ kho lưu trữ." },
          { status: upstream.status === 404 ? 404 : 502 }
        );
      }
      const headers = new Headers();
      headers.set(
        "Content-Type",
        upstream.headers.get("content-type") || attachment.mimeType
      );
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cache-Control", IMMUTABLE_PRIVATE_IMAGE_CACHE);
      headers.set("X-Content-Type-Options", "nosniff");
      const contentLen = upstream.headers.get("content-length");
      if (contentLen) headers.set("Content-Length", contentLen);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) headers.set("Content-Range", contentRange);
      const fallbackBase =
        attachment.kind === "VIDEO"
          ? "video-chat"
          : attachment.kind === "FILE"
            ? "tep-dinh-kem"
            : "anh-chat";
      const safeName = sanitizeDownloadFilename(
        attachment.fileName,
        fallbackBase,
        attachment.mimeType
      );
      const asciiName = safeName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
      headers.set(
        "Content-Disposition",
        `${shouldForceAttachment ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
      );
      return new NextResponse(upstream.body, {
        status: upstream.status,
        headers,
      });
    }

    return NextResponse.redirect(
      buildPublicBlobRedirectUrl(attachment.blobUrl, shouldForceAttachment),
      { status: 307 }
    );
  }

  if (attachment.chunks.length < attachment.chunkCount) {
    return NextResponse.json(
      { error: "Tệp đang tải lên chưa hoàn tất." },
      { status: 404 }
    );
  }

  // Xây bảng vị trí byte của từng mảnh để chỉ đọc đúng 1–2 mảnh cần thiết khi tua video
  const chunkOffsets: Array<{
    chunkIndex: number;
    start: number;
    end: number;
    sizeBytes: number;
  }> = [];
  let totalSize = 0;
  for (const c of attachment.chunks) {
    chunkOffsets.push({
      chunkIndex: c.chunkIndex,
      start: totalSize,
      end: totalSize + c.sizeBytes - 1,
      sizeBytes: c.sizeBytes,
    });
    totalSize += c.sizeBytes;
  }

  if (totalSize <= 0) {
    return NextResponse.json({ error: "Tệp rỗng." }, { status: 404 });
  }

  const fallbackBase =
    attachment.kind === "VIDEO"
      ? "video-chat"
      : attachment.kind === "FILE"
        ? "tep-dinh-kem"
        : "anh-chat";
  const safeName = sanitizeDownloadFilename(
    attachment.fileName,
    fallbackBase,
    attachment.mimeType
  );
  const asciiName = safeName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  const disposition = `${shouldForceAttachment ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;

  const baseHeaders: Record<string, string> = {
    "Content-Type": attachment.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": IMMUTABLE_PRIVATE_IMAGE_CACHE,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": disposition,
    ...(attachment.kind === "FILE" && !isInlineSafeFile
      ? { "Content-Security-Policy": "default-src 'none'; sandbox" }
      : {}),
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
    const chunkRows = await prisma.chatAttachmentChunk.findMany({
      where: {
        attachmentId: id,
        chunkIndex: { in: neededMeta.map((m) => m.chunkIndex) },
      },
      orderBy: { chunkIndex: "asc" },
      select: {
        chunkIndex: true,
        data: true,
      },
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

  // Non-range request:
  // Tệp nhỏ (<= 3MB, toàn bộ ảnh & video ngắn) trả thẳng 200 OK;
  // Tệp lớn (> 3MB, ví dụ tải xuống video dài) stream tuần tự từng mảnh để tiết kiệm RAM.
  if (totalSize <= MAX_CHAT_CHUNK_BYTES) {
    const rows = await prisma.chatAttachmentChunk.findMany({
      where: { attachmentId: id },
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
      const row = await prisma.chatAttachmentChunk.findUnique({
        where: {
          attachmentId_chunkIndex: {
            attachmentId: id,
            chunkIndex: nextIndex,
          },
        },
        select: { data: true },
      });
      if (!row) {
        controller.error(new Error("Missing attachment chunk"));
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
