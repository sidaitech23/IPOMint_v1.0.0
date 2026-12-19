import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { collectIpoWatch } from "../collectors/ipowatchCollector";
import { collectIpoSmart } from "../collectors/iposmartCollector";
import { collectLiveIpos } from "../collectors/liveIpoCollector";

async function auditDiscovery() {
  console.log("=== PHASE 6 BATCH 1: ROOT-CAUSE AUDIT OF IPO DISCOVERY ===\n");

  // 1. Inspect recent sync logs in database
  console.log("1. Recent sync_logs in Neon PostgreSQL:");
  try {
    const logsRes: any = await db.execute(sql`
      SELECT id, source, rows_fetched, rows_failed, duration_ms, timestamp, status
      FROM sync_logs
      ORDER BY timestamp DESC
      LIMIT 10;
    `);
    const rows = logsRes.rows || logsRes;
    if (rows.length === 0) {
      console.log("   (No sync logs recorded yet)");
    } else {
      console.table(rows);
    }
  } catch (err: any) {
    console.log("   Failed to query sync_logs:", err.message);
  }

  // 2. Inspect the 3 upcoming and recently closed IPOs in the database
  console.log("\n2. Status & Dates of current IPO records in Neon:");
  try {
    const upcomingIpos: any = await db.execute(sql`
      SELECT id, symbol, name, status, open_date, close_date, listing_date, type, source, updated_at
      FROM ipos
      WHERE status = 'upcoming'
      ORDER BY id ASC;
    `);
    const upRows = upcomingIpos.rows || upcomingIpos;
    console.log(`   Upcoming IPOs count: ${upRows.length}`);
    console.table(upRows);

    const latestIpos: any = await db.execute(sql`
      SELECT id, symbol, name, status, open_date, close_date, listing_date, type, updated_at
      FROM ipos
      ORDER BY updated_at DESC
      LIMIT 5;
    `);
    const lateRows = latestIpos.rows || latestIpos;
    console.log("\n   Latest 5 updated IPOs in DB:");
    console.table(lateRows);
  } catch (err: any) {
    console.log("   Failed to query upcoming IPOs:", err.message);
  }

  // 3. Test IPO Watch Collector live
  console.log("\n3. Testing IPO Watch Collector live:");
  const t0 = Date.now();
  try {
    const ipowatchRes = await collectIpoWatch();
    console.log(`   ✓ IPO Watch returned ${ipowatchRes.length} records in ${Date.now() - t0}ms`);
    if (ipowatchRes.length > 0) {
      console.log("   Sample records:", ipowatchRes.slice(0, 3).map(r => ({ id: r.id, name: r.name, openDate: r.openDate, closeDate: r.closeDate, status: r.status, gmp: r.gmp })));
    }
  } catch (err: any) {
    console.log(`   ✗ IPO Watch threw: ${err.message} (${Date.now() - t0}ms)`);
  }

  // 4. Test IPO Smart Collector live
  console.log("\n4. Testing IPO Smart Collector live:");
  const t1 = Date.now();
  try {
    const iposmartRes = await collectIpoSmart();
    console.log(`   ✓ IPO Smart returned ${iposmartRes.length} records in ${Date.now() - t1}ms`);
    if (iposmartRes.length > 0) {
      console.log("   Sample records:", iposmartRes.slice(0, 3).map(r => ({ id: r.id, name: r.name, openDate: r.openDate, closeDate: r.closeDate, status: r.status })));
    }
  } catch (err: any) {
    console.log(`   ✗ IPO Smart threw: ${err.message} (${Date.now() - t1}ms)`);
  }

  // 5. Test Full live cascade
  console.log("\n5. Testing Full collectLiveIpos cascade:");
  const t2 = Date.now();
  try {
    const liveRes = await collectLiveIpos();
    console.log(`   Cascade result: providerUsed=${liveRes.providerUsed}, count=${liveRes.ipos.length}, allFailed=${liveRes.allFailed} in ${Date.now() - t2}ms`);
    if (liveRes.ipos.length > 0) {
      console.log("   First 3 cascade items:", liveRes.ipos.slice(0, 3).map(r => ({ name: r.name, type: r.type, open: r.openDate, close: r.closeDate, status: r.status })));
    }
  } catch (err: any) {
    console.log(`   ✗ collectLiveIpos threw: ${err.message}`);
  }

  process.exit(0);
}

auditDiscovery().catch(err => {
  console.error("Discovery audit failed:", err);
  process.exit(1);
});
