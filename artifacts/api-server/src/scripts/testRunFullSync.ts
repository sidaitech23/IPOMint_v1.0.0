import "../loadEnv";
import { runFullSync } from "../collectors/ipoAggregator";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function testSync() {
  console.log("=== TESTING runFullSync() DIRECTLY ===");

  const prevCount: any = await db.execute(sql`SELECT count(*)::int as c FROM ipos`);
  console.log(`IPOs count before sync: ${prevCount.rows ? prevCount.rows[0].c : prevCount[0].c}`);

  const syncResult = await runFullSync();
  console.log("runFullSync() returned:", syncResult);

  const newCount: any = await db.execute(sql`SELECT count(*)::int as c FROM ipos`);
  console.log(`IPOs count after sync: ${newCount.rows ? newCount.rows[0].c : newCount[0].c}`);

  const liveUpcoming: any = await db.execute(sql`
    SELECT id, name, status, open_date, close_date, type, source
    FROM ipos
    WHERE status IN ('live', 'upcoming')
    ORDER BY close_date DESC
    LIMIT 10;
  `);
  console.log("\nTop Live/Upcoming in DB now:");
  console.table(liveUpcoming.rows || liveUpcoming);

  process.exit(0);
}

testSync().catch(err => {
  console.error("testSync failed:", err);
  process.exit(1);
});
