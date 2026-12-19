import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function inspectExistingGmp() {
  const res = await db.execute(sql`
    SELECT id, ipo_id, gmp, source, recorded_at
    FROM ipo_gmp_history
    ORDER BY recorded_at DESC
    LIMIT 10;
  `);
  console.log("Sample records from ipo_gmp_history:");
  console.table(res.rows || res);
}

inspectExistingGmp().catch(console.error);
