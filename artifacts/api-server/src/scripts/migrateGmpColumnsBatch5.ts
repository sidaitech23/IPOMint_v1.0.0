import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function runSafeGmpColumnMigration() {
  console.log("Adding distinct timestamp columns to ipo_gmp_history safely...");

  await db.execute(sql`
    ALTER TABLE ipo_gmp_history 
    ADD COLUMN IF NOT EXISTS source_publication_time TIMESTAMP,
    ADD COLUMN IF NOT EXISTS issuer_observation_time TEXT,
    ADD COLUMN IF NOT EXISTS fetched_at TIMESTAMP;
  `);

  console.log("Columns verified successfully!");
}

runSafeGmpColumnMigration().catch(console.error);
