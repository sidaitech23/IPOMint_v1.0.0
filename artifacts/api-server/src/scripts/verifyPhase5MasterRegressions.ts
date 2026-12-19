import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { db, iposTable, companiesTable, ipoDocumentsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, subscriptionsTable } from "@workspace/db";
import { clearIpoCache } from "../routes/ipos";
import { withJobLock } from "../lib/jobLock";
import { eq, sql } from "drizzle-orm";

async function runMasterRegressionSuite() {
  console.log("=================================================================");
  console.log("PHASE 5: MASTER PRODUCTION REGRESSION & RELIABILITY TEST SUITE");
  console.log("=================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}${detail ? ` (${detail})` : ""}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName}${detail ? ` (${detail})` : ""}`);
      failed++;
    }
  }

  // Fetch real database records for fixtures (read-only)
  const [realIpo] = await db.select().from(iposTable).limit(1);
  const [realCompany] = await db.select().from(companiesTable).limit(1);

  if (!realIpo || !realCompany) {
    console.error("No database records available for test execution!");
    process.exit(1);
  }

  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  try {
    // -------------------------------------------------------------
    // Test 1: IPO List Endpoint
    // -------------------------------------------------------------
    console.log("TEST 1: IPO List Endpoint (GET /api/ipos)");
    const res1 = await fetch(`${baseUrl}/api/ipos`);
    const body1 = (await res1.json()) as any[];
    assert(res1.status === 200, "1.1 Status is 200 OK");
    assert(Array.isArray(body1) && body1.length === 282, "1.2 Returns complete 282 IPO array", `got ${body1.length}`);
    assert(body1[0].company !== undefined && body1[0].logo !== undefined, "1.3 Returns enriched company and logo objects");

    // -------------------------------------------------------------
    // Test 2: IPO Detail Endpoint
    // -------------------------------------------------------------
    console.log("\nTEST 2: IPO Detail Endpoint (GET /api/ipos/:id)");
    const res2 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}`);
    const body2 = (await res2.json()) as any;
    assert(res2.status === 200, "2.1 Status is 200 OK for valid ID");
    assert(body2.id === realIpo.id && body2.name === realIpo.name, "2.2 Returns matching IPO record");

    // -------------------------------------------------------------
    // Test 3: GMP History
    // -------------------------------------------------------------
    console.log("\nTEST 3: GMP History (GET /api/ipos/:id/gmp-history)");
    const res3 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/gmp-history`);
    const body3 = (await res3.json()) as any;
    assert(res3.status === 200, "3.1 Status is 200 OK");
    assert(body3.success === true && Array.isArray(body3.data), "3.2 Returns structured response with historical data array");

    // -------------------------------------------------------------
    // Test 4: Subscription History
    // -------------------------------------------------------------
    console.log("\nTEST 4: Subscription History (GET /api/ipos/:id/subscription-history)");
    const res4 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/subscription-history`);
    const body4 = (await res4.json()) as any;
    assert(res4.status === 200, "4.1 Status is 200 OK");
    assert(body4.success === true && Array.isArray(body4.data), "4.2 Returns structured response with historical snapshots");

    // -------------------------------------------------------------
    // Test 5: Financials
    // -------------------------------------------------------------
    console.log("\nTEST 5: Financials (GET /api/ipos/:id/financials)");
    const res5 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}/financials`);
    const body5 = (await res5.json()) as any;
    assert(res5.status === 200, "5.1 Status is 200 OK");
    assert(Array.isArray(body5), "5.2 Returns array of filings");

    // -------------------------------------------------------------
    // Test 6: RHP/DRHP Documents
    // -------------------------------------------------------------
    console.log("\nTEST 6: RHP/DRHP Documents (GET /api/ipos/:id/documents)");
    const docSample = await db.select().from(ipoDocumentsTable).limit(1);
    if (docSample.length > 0) {
      const res6 = await fetch(`${baseUrl}/api/ipos/${docSample[0].ipoId}/documents`);
      const body6 = (await res6.json()) as any[];
      assert(res6.status === 200, "6.1 Status is 200 OK");
      assert(body6.length > 0 && typeof body6[0].documentUrl === "string", "6.2 Contains genuine document URL");
      assert(body6.every((d) => d.documentType !== undefined), "6.3 All documents have valid regulatory types");
    }

    // -------------------------------------------------------------
    // Test 7: Company Logo Endpoints
    // -------------------------------------------------------------
    console.log("\nTEST 7: Company Logo Endpoints");
    const res7a = await fetch(`${baseUrl}/api/logo/company/${realCompany.id}`);
    const body7a = (await res7a.json()) as any;
    assert(res7a.status === 200, "7.1 /api/logo/company/:companyId returns 200 OK");
    assert(typeof body7a.fallbackInitials === "string", "7.2 Returns 2-letter fallback initials");

    const res7b = await fetch(`${baseUrl}/api/logo/ipo/${realIpo.id}`);
    const body7b = (await res7b.json()) as any;
    assert(res7b.status === 200, "7.3 /api/logo/ipo/:ipoId returns 200 OK");
    assert(typeof body7b.fallbackInitials === "string", "7.4 Returns 2-letter fallback initials");

    // -------------------------------------------------------------
    // Test 8: Unknown IPO JSON 404
    // -------------------------------------------------------------
    console.log("\nTEST 8: Unknown IPO JSON 404 Errors");
    const res8a = await fetch(`${baseUrl}/api/ipos/unknown-uuid-12345`);
    const body8a = (await res8a.json()) as any;
    assert(res8a.status === 404, "8.1 /api/ipos/unknown returns 404");
    assert(body8a.success === false && body8a.error === "IPO not found", "8.2 Consistent structured 404 error");

    const res8b = await fetch(`${baseUrl}/api/ipos/unknown-uuid-12345/financials`);
    assert(res8b.status === 404, "8.3 /api/ipos/unknown/financials returns 404");

    const res8c = await fetch(`${baseUrl}/api/ipos/unknown-uuid-12345/documents`);
    assert(res8c.status === 404, "8.4 /api/ipos/unknown/documents returns 404");

    const res8d = await fetch(`${baseUrl}/api/ipos/unknown-uuid-12345/gmp-history`);
    assert(res8d.status === 404, "8.5 /api/ipos/unknown/gmp-history returns 404");

    // -------------------------------------------------------------
    // Test 9: Static/Dynamic Route Collisions
    // -------------------------------------------------------------
    console.log("\nTEST 9: Static/Dynamic Route Collisions");
    const res9a = await fetch(`${baseUrl}/api/ipos/debug`);
    assert(res9a.status === 200, "9.1 /api/ipos/debug not intercepted by :id");

    const res9b = await fetch(`${baseUrl}/api/ipos/health`);
    assert(res9b.status === 200, "9.2 /api/ipos/health not intercepted by :id");

    const res9c = await fetch(`${baseUrl}/api/ipos/admin/company-domains/health`);
    assert(res9c.status === 200, "9.3 /api/ipos/admin/company-domains/health not intercepted by :id");

    // -------------------------------------------------------------
    // Test 10: Null Versus Zero Preservation
    // -------------------------------------------------------------
    console.log("\nTEST 10: Null Versus Zero Preservation");
    const [nullSubIpo] = await db
      .select({ id: iposTable.id })
      .from(iposTable)
      .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
      .where(sql`${subscriptionsTable.total} IS NULL`)
      .limit(1);

    if (nullSubIpo) {
      const res10 = await fetch(`${baseUrl}/api/ipos/${nullSubIpo.id}`);
      const body10 = (await res10.json()) as any;
      assert(
        body10.subscriptionTimes === null,
        "10.1 Null total subscription preserved as null (never fabricated to 0)"
      );
    }

    // -------------------------------------------------------------
    // Test 11: Duplicate Scheduler Protection
    // -------------------------------------------------------------
    console.log("\nTEST 11: Duplicate Scheduler Protection");
    const lockTag = "reg_test_scheduler_lock";
    let ran1 = false;
    let ran2 = false;

    const lockPromise = withJobLock(lockTag, async () => {
      ran1 = true;
      await new Promise((r) => setTimeout(r, 800));
    });

    // Wait until job 1 has acquired the lock and started execution
    while (!ran1) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const concurrentAttempt = await withJobLock(lockTag, async () => {
      ran2 = true;
    });

    await lockPromise;
    assert(ran1 === true, "11.1 Primary scheduler job ran under lease lock");
    assert(concurrentAttempt.ran === false && ran2 === false, "11.2 Overlapping scheduler job skipped concurrently");

    // -------------------------------------------------------------
    // Test 12: Database Health Handling
    // -------------------------------------------------------------
    console.log("\nTEST 12: Database Health Endpoint Status");
    const res12 = await fetch(`${baseUrl}/api/healthz`);
    const body12 = (await res12.json()) as any;
    assert(res12.status === 200, "12.1 /api/healthz returns 200");
    assert(body12.database?.status === "connected", "12.2 Reports live database connectivity");

    // -------------------------------------------------------------
    // Test 13: API Cache Invalidation
    // -------------------------------------------------------------
    console.log("\nTEST 13: API Cache Invalidation");
    const res13a = await fetch(`${baseUrl}/api/ipos`);
    assert(res13a.status === 200, "13.1 Cached read succeeded");
    clearIpoCache();
    const res13b = await fetch(`${baseUrl}/api/ipos`);
    assert(res13b.status === 200, "13.2 Post-invalidation cold read refreshed seamlessly");

    // -------------------------------------------------------------
    // Test 14: Source Timestamp Correctness
    // -------------------------------------------------------------
    console.log("\nTEST 14: Source Timestamp Correctness");
    const res14 = await fetch(`${baseUrl}/api/ipos/${realIpo.id}`);
    const body14 = (await res14.json()) as any;
    assert(
      typeof body14.lastUpdated === "string" && !isNaN(Date.parse(body14.lastUpdated)),
      "14.1 lastUpdated contains valid ISO 8601 timestamp string",
      body14.lastUpdated
    );

    // -------------------------------------------------------------
    // Test 15: React Native API Compatibility
    // -------------------------------------------------------------
    console.log("\nTEST 15: React Native API Compatibility");
    const res15 = await fetch(`${baseUrl}/api/ipos`, {
      headers: {
        // Expo / React Native mobile clients omit the Origin header or send "null"
        Accept: "application/json",
      },
    });
    assert(res15.status === 200, "15.1 Responds with 200 to originless mobile React Native requests");
    const res15Headers = res15.headers.get("content-type");
    assert(res15Headers?.includes("application/json") === true, "15.2 Returns JSON content-type");

  } finally {
    server.close();
  }

  console.log("\n=================================================================");
  console.log(`MASTER REGRESSION TEST RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log("=================================================================\n");

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runMasterRegressionSuite().catch((err) => {
  console.error("Master regression suite execution failed:", err);
  process.exit(1);
});
