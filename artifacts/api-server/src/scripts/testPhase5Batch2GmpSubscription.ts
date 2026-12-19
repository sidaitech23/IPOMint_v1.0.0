import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { db, iposTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, subscriptionsTable } from "@workspace/db";
import { desc, eq, isNotNull, sql } from "drizzle-orm";

async function runTests() {
  console.log("=== PHASE 5 BATCH 2: GMP & SUBSCRIPTION DATA INTEGRITY TESTS ===\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string) {
    if (condition) {
      console.log(`  ✓ ${msg}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${msg}`);
      failed++;
    }
  }

  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  try {
    // 1. GMP History Ingestion & Database Integrity
    console.log("1. Testing GMP History Database Integrity");
    const [gmpCount] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoGmpHistoryTable);
    assert(gmpCount.count > 0, `Database has real GMP history records (count: ${gmpCount.count})`);

    // Find an IPO that has multiple GMP history rows
    const gmpIpos = await db
      .select({ ipoId: ipoGmpHistoryTable.ipoId, count: sql<number>`count(*)::int` })
      .from(ipoGmpHistoryTable)
      .groupBy(ipoGmpHistoryTable.ipoId)
      .having(sql`count(*) > 1`)
      .limit(1);

    assert(gmpIpos.length > 0, `Found IPO with multiple GMP history points: "${gmpIpos[0]?.ipoId}"`);

    if (gmpIpos.length > 0) {
      const testIpoId = gmpIpos[0].ipoId;
      console.log(`\n2. Testing GET /api/ipos/:id/gmp-history for "${testIpoId}"`);
      const resGmp = await fetch(`${baseUrl}/api/ipos/${testIpoId}/gmp-history`);
      const bodyGmp = (await resGmp.json()) as any;

      assert(resGmp.status === 200, `Status is 200`);
      assert(bodyGmp.success === true, `Body has success: true`);
      assert(bodyGmp.ipoId === testIpoId, `Body has matching ipoId`);
      assert(Array.isArray(bodyGmp.data), `Body data is an array`);
      assert(bodyGmp.data.length >= 2, `Returned at least 2 historical points (got ${bodyGmp.data.length})`);

      // Verify reverse chronological ordering
      let isOrdered = true;
      for (let i = 0; i < bodyGmp.data.length - 1; i++) {
        const t1 = new Date(bodyGmp.data[i].recordedAt).getTime();
        const t2 = new Date(bodyGmp.data[i + 1].recordedAt).getTime();
        if (t1 < t2) {
          isOrdered = false;
          break;
        }
      }
      assert(isOrdered, `GMP history records are sorted in descending timestamp order`);

      // Verify source attribution
      const hasSources = bodyGmp.data.every((r: any) => typeof r.source === "string" && r.source.length > 0);
      assert(hasSources, `All records have genuine source attribution strings`);
    }

    // 3. Subscription History Database Integrity
    console.log("\n3. Testing Subscription History Database Integrity");
    const [subHistCount] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoSubscriptionHistoryTable);
    assert(subHistCount.count > 0, `Database has subscription history records (count: ${subHistCount.count})`);

    const subIpoSample = await db.select().from(ipoSubscriptionHistoryTable).limit(1);
    if (subIpoSample.length > 0) {
      const subIpoId = subIpoSample[0].ipoId;
      console.log(`\n4. Testing GET /api/ipos/:id/subscription-history for "${subIpoId}"`);
      const resSub = await fetch(`${baseUrl}/api/ipos/${subIpoId}/subscription-history`);
      const bodySub = (await resSub.json()) as any;

      assert(resSub.status === 200, `Status is 200`);
      assert(bodySub.success === true, `Body has success: true`);
      assert(Array.isArray(bodySub.data), `Body data is an array`);
      assert(bodySub.data.length > 0, `Returned history items`);
      assert(bodySub.data[0].source !== undefined, `Record includes source attribution`);
    }

    // 5. Verify Null vs Zero Distinction in Subscription
    console.log("\n5. Testing Null vs Zero Distinction in Subscriptions");
    // Find an IPO with NULL subscription
    const [nullSubRow] = await db
      .select({ id: iposTable.id })
      .from(iposTable)
      .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
      .where(sql`${subscriptionsTable.total} IS NULL`)
      .limit(1);

    if (nullSubRow) {
      const resNullSub = await fetch(`${baseUrl}/api/ipos/${nullSubRow.id}`);
      const bodyNullSub = (await resNullSub.json()) as any;
      assert(
        bodyNullSub.subscription === null || bodyNullSub.subscription?.total === null,
        `Unpublished subscription is preserved as null, NOT converted to 0 (got: ${JSON.stringify(bodyNullSub.subscription)})`
      );
    }

    // 6. Verify Null GMP is not fabricated into listing gain
    console.log("\n6. Testing Authentic GMP (No Fabrication)");
    const [nullGmpRow] = await db
      .select({ id: iposTable.id })
      .from(iposTable)
      .where(sql`${iposTable.gmp} IS NULL`)
      .limit(1);

    if (nullGmpRow) {
      const resNullGmp = await fetch(`${baseUrl}/api/ipos/${nullGmpRow.id}`);
      const bodyNullGmp = (await resNullGmp.json()) as any;
      assert(
        bodyNullGmp.gmp === null && bodyNullGmp.gmpValue === null,
        `Unannounced GMP is preserved as null, NOT fabricated (gmp: ${bodyNullGmp.gmp}, gmpValue: ${bodyNullGmp.gmpValue})`
      );
    }

  } finally {
    server.close();
  }

  console.log(`\n==========================================`);
  console.log(`RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log(`==========================================\n`);

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
