import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable, syncLogsTable } from "@workspace/db";
import { sql, desc } from "drizzle-orm";

async function auditWrites() {
  console.log("=== PRODUCTION DATABASE WRITE AUDIT MANIFEST ===");

  // 1. Sync Logs in DB
  const recentSyncs = await db
    .select()
    .from(syncLogsTable)
    .orderBy(desc(syncLogsTable.timestamp))
    .limit(5);

  console.log("\n1. Sync Log Executions Recorded in DB:");
  console.table(recentSyncs);

  // 2. Recent GMP History Writes
  const recentGmpWrites = await db
    .select({
      id: ipoGmpHistoryTable.id,
      ipoId: ipoGmpHistoryTable.ipoId,
      gmp: ipoGmpHistoryTable.gmp,
      source: ipoGmpHistoryTable.source,
      recordedAt: ipoGmpHistoryTable.recordedAt,
    })
    .from(ipoGmpHistoryTable)
    .orderBy(desc(ipoGmpHistoryTable.recordedAt))
    .limit(15);

  console.log("\n2. Exact Recent GMP History Writes (Rows, IDs, Timestamps):");
  console.table(recentGmpWrites);

  // 3. Exact table row counts
  const [iposCount] = await db.select({ c: sql<number>`count(*)::int` }).from(iposTable);
  const [gmpCount] = await db.select({ c: sql<number>`count(*)::int` }).from(ipoGmpHistoryTable);
  console.log(`\nCurrent DB counts: ipos = ${iposCount.c}, ipo_gmp_history = ${gmpCount.c}`);

  process.exit(0);
}

auditWrites().catch(console.error);
