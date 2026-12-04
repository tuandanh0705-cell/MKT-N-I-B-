import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import pg from "pg";

const isVercel = process.env.VERCEL === "1";
const runMigrationOnly = process.argv.includes("--migrate-inline-media");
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

async function main() {
  if (runMigrationOnly) {
    if (!directUrl) {
      console.error("[sync-db] DATABASE_URL is missing for --migrate-inline-media.");
      process.exit(1);
    }
    await migrateLegacyInlineMedia(directUrl);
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
}

main().catch((err) => {
  console.error("[sync-db] Error:", err);
  process.exit(1);
});
