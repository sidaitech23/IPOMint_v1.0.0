import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function debugStep7() {
  console.log("========================================================");
  console.log("STEP 7 — CHECK COLLECTOR IS REALLY RUNNING");
  console.log("========================================================");

  const syncLogs: any = await db.execute(sql`
    SELECT *
    FROM sync_logs
    WHERE source ILIKE '%subscription%'
       OR source ILIKE '%gmp%'
       OR source ILIKE '%ipo%'
    ORDER BY timestamp DESC
    LIMIT 20;
  `);

  console.log("SYNC LOGS QUERY RESULT:");
  console.table(syncLogs.rows || syncLogs);

  process.exit(0);
}

debugStep7().catch(err => console.error(err));
