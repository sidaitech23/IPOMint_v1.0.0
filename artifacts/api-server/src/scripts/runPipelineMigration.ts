import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  console.log("Running programmatic migration for pipeline columns...");
  await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS pipeline_status TEXT;`);
  await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS pipeline_reason TEXT;`);
  await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS pipeline_last_checked_at TIMESTAMP;`);
  console.log("Successfully ensured pipeline_status, pipeline_reason, and pipeline_last_checked_at exist on ipos table!");
  process.exit(0);
}

main().catch(err => {
  console.error("Migration failed:", err);
  process.exit(1);
});

