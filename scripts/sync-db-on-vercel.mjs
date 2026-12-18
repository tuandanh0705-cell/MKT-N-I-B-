import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import pg from "pg";

const isVercel = process.env.VERCEL === "1";
const runMigrationOnly = process.argv.includes("--migrate-inline-media");
const runTrackingMigrationOnly = process.argv.includes("--migrate-tracking-tasks");
const directUrl =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DIRECT_URL ||
  process.env.DATABASE_URL;

/**
 * Tách 100% ảnh Base64 (`data:image/...`) cũ khỏi các cột URL thường sang cột `inline*`
 * để các câu truy vấn danh sách không bao giờ truyền hàng MB ảnh qua băng thông Neon.
 * Hoàn toàn an toàn & idempotent (chạy lại bao nhiêu lần cũng 0 mất dữ liệu).
 */
async function migrateLegacyInlineMedia(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const assetRes = await client.query(`
      UPDATE "AssetLink"
      SET "inlineData" = COALESCE("inlineData", "url"),
          "url" = '/api/assets/' || "id"
      WHERE "url" LIKE 'data:image/%'
    `);

    const commentRes = await client.query(`
      UPDATE "TaskComment"
      SET "inlineAttachmentData" = COALESCE("inlineAttachmentData", "attachmentUrl"),
          "attachmentUrl" = '/api/comments/' || "id" || '/attachment'
      WHERE "attachmentUrl" LIKE 'data:image/%'
    `);

    const chatMsgRes = await client.query(`
      UPDATE "ChatMessage"
      SET "inlineAttachmentData" = COALESCE("inlineAttachmentData", "attachmentUrl"),
          "attachmentUrl" = '/api/chat/messages/' || "id" || '/attachment'
      WHERE "attachmentUrl" LIKE 'data:image/%'
    `);

    const stickerRes = await client.query(`
      UPDATE "ChatSticker"
      SET "inlineImageData" = COALESCE("inlineImageData", "imageUrl"),
          "imageUrl" = '/api/chat/stickers/' || "id" || '/image'
      WHERE "imageUrl" LIKE 'data:image/%'
    `);

    const movedTotal =
      (assetRes.rowCount || 0) +
      (commentRes.rowCount || 0) +
      (chatMsgRes.rowCount || 0) +
      (stickerRes.rowCount || 0);

    if (movedTotal > 0) {
      console.log(
        `[sync-db] Migrated legacy inline Base64 media -> cached API URLs: ` +
          `AssetLink=${assetRes.rowCount || 0}, ` +
          `TaskComment=${commentRes.rowCount || 0}, ` +
          `ChatMessage=${chatMsgRes.rowCount || 0}, ` +
          `ChatSticker=${stickerRes.rowCount || 0}`
      );
    } else {
      console.log("[sync-db] Legacy inline Base64 media already clean (0 rows to migrate).");
    }
  } finally {
    await client.end();
  }
}

/**
 * Tự động chuyển các phiếu "Giao việc / Tạo Task" cũ (tạo trước khi có cột `isTrackingOnly`)
 * sang `isTrackingOnly = true` để khớp Hướng 2:
 * - Không phải Order Media (`isMediaOrder = false`, không phải MEDIA_IMAGE/MEDIA_VIDEO)
 * - Không phải Đơn ngoài team (`isOutsideDepartment = false`)
 * - Chưa có cấu trúc bài viết Nội dung chi tiết (`postFormat`, `contentAngle`, `matrixIdeaId`, `tiktokMetaJson`, `scheduledPublishAt` đều trống)
 * - Chưa có nội dung caption, chưa gắn link sản phẩm, chưa từng gửi duyệt/duyệt, và chưa có asset DEMO/FINAL/PUBLISHED_LINK
 * - Đang ở trạng thái DRAFT hoặc IN_PROGRESS
 * An toàn 100% & idempotent: không bao giờ đụng tới bài viết thật trong Nội dung chi tiết hay đơn Media.
 */
async function migrateLegacyTrackingTasks(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const res = await client.query(`
      UPDATE "Task" t
      SET "isTrackingOnly" = true
      WHERE t."isTrackingOnly" = false
        AND t."isMediaOrder" = false
        AND t."isOutsideDepartment" = false
        AND t."deletedAt" IS NULL
        AND t."taskType" NOT IN ('MEDIA_IMAGE', 'MEDIA_VIDEO')
        AND t."postFormat" IS NULL
        AND t."contentAngle" IS NULL
        AND t."matrixIdeaId" IS NULL
        AND t."tiktokMetaJson" IS NULL
        AND (t."caption" IS NULL OR BTRIM(t."caption") = '')
        AND (t."productLink" IS NULL OR BTRIM(t."productLink") = '')
        AND t."scheduledPublishAt" IS NULL
        AND t."submittedAt" IS NULL
        AND t."approvedAt" IS NULL
        AND t."status" IN ('DRAFT', 'IN_PROGRESS')
        AND NOT EXISTS (
          SELECT 1
          FROM "AssetLink" a
          WHERE a."taskId" = t."id"
            AND a."kind" IN ('DEMO', 'FINAL', 'PUBLISHED_LINK')
        )
    `);
    const count = res.rowCount || 0;
    if (count > 0) {
      console.log(
        `[sync-db] Migrated ${count} legacy assignment task(s) -> isTrackingOnly=true.`
      );
    } else {
      console.log("[sync-db] Legacy tracking tasks already up to date (0 rows).");
    }
  } finally {
    await client.end();
  }
}

async function main() {
  if (runMigrationOnly) {
    if (!directUrl) {
      console.error("[sync-db] DATABASE_URL is missing for --migrate-inline-media.");
      process.exit(1);
    }
    await migrateLegacyInlineMedia(directUrl);
    process.exit(0);
  }

  if (runTrackingMigrationOnly) {
    if (!directUrl) {
      console.error("[sync-db] DATABASE_URL is missing for --migrate-tracking-tasks.");
      process.exit(1);
    }
    await migrateLegacyTrackingTasks(directUrl);
    process.exit(0);
  }

  if (!isVercel) {
    console.log(
      "[sync-db] Local build detected — skipping automatic prisma db push."
    );
    process.exit(0);
  }

  if (!directUrl) {
    console.warn(
      "[sync-db] VERCEL=1 but DATABASE_URL is missing — skipping prisma db push."
    );
    process.exit(0);
  }

  console.log("[sync-db] Vercel build detected — syncing Prisma schema to DB...");

  const prismaCli = path.resolve("node_modules/prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "db", "push"], {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: directUrl,
    },
  });

  console.log("[sync-db] Prisma schema synced successfully.");

  await migrateLegacyInlineMedia(directUrl);
  await migrateLegacyTrackingTasks(directUrl);
}

main().catch((err) => {
  console.error("[sync-db] Error:", err);
  process.exit(1);
});
