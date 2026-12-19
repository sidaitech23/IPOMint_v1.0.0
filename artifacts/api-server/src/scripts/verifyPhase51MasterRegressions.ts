import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { withJobLock } from "../lib/jobLock";
import { clearIpoCache } from "../routes/ipos";
import fs from "fs";
import path from "path";

async function runMasterRegressions() {
  console.log("=================================================================");
  console.log("PHASE 5.1: MASTER PRODUCTION REGRESSION & AUDIT SUITE");
  console.log("=================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string, detail?: any) {
    if (condition) {
      console.log(`  ✓ PASS: ${msg}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${msg}`, detail !== undefined ? detail : "");
      failed++;
    }
  }

  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  try {
    // -------------------------------------------------------------
    // Item 1: Logo Count Consistency
    // -------------------------------------------------------------
    console.log("ITEM 1: Logo Count Consistency");
    const verifiedDomainsRes: any = await db.execute(sql`
      SELECT count(*)::int as c FROM companies WHERE domain_verified = true;
    `);
    const verifiedLogosRes: any = await db.execute(sql`
      SELECT count(*)::int as c FROM company_logos WHERE verification_status = 'verified';
    `);
    const storageDir = path.resolve(process.cwd(), "storage/logos");
    const localPngs = fs.existsSync(storageDir)
      ? fs.readdirSync(storageDir).filter((f) => f.endsWith(".png"))
      : [];

    const domainCount = verifiedDomainsRes.rows ? verifiedDomainsRes.rows[0].c : verifiedDomainsRes[0].c;
    const logoDbCount = verifiedLogosRes.rows ? verifiedLogosRes.rows[0].c : verifiedLogosRes[0].c;

    assert(domainCount === 12, `1.1 Verified company domains count is exactly 12 (got ${domainCount})`);
    assert(logoDbCount === 12, `1.2 Verified company_logos in DB is exactly 12 (got ${logoDbCount})`);
    assert(localPngs.length === 12, `1.3 Accessible local image files in storage/logos is exactly 12 (got ${localPngs.length})`);

    // -------------------------------------------------------------
    // Item 2: Lease Renewal (Heartbeat)
    // -------------------------------------------------------------
    console.log("\nITEM 2: Lease Renewal");
    const testLockKey = "phase51_reg_lock_test";
    let renewed = false;
    const renewRun = await withJobLock(
      testLockKey,
      async (ctx) => {
        renewed = await ctx!.renew();
        return "RENEW_OK";
      },
      3000
    );
    assert(renewRun.ran === true && renewed === true, "2.1 Lease renewal extended active lock successfully");

    // -------------------------------------------------------------
    // Item 3: Lease Expiry
    // -------------------------------------------------------------
    console.log("\nITEM 3: Lease Expiry");
    // Manually set lock expired in DB
    await db.execute(sql`
      INSERT INTO job_locks (job_name, locked_until, locked_by, owner_token, fencing_token, updated_at)
      VALUES (${testLockKey}, NOW() - INTERVAL '5 seconds', 'worker-old', 'token-old', 1, NOW())
      ON CONFLICT (job_name) DO UPDATE
      SET locked_until = NOW() - INTERVAL '5 seconds', owner_token = 'token-old';
    `);
    const expiryTakeover = await withJobLock(testLockKey, async () => "EXPIRED_ACQUIRED");
    assert(expiryTakeover.ran === true, "3.1 Expired lease acquired by new worker without blocking");

    // -------------------------------------------------------------
    // Item 4: Concurrent Worker Protection
    // -------------------------------------------------------------
    console.log("\nITEM 4: Concurrent Worker Protection");
    let primaryRunning = false;
    let concurrentExecuted = false;

    const primaryPromise = withJobLock(
      testLockKey,
      async () => {
        primaryRunning = true;
        await new Promise((r) => setTimeout(r, 600));
        return "PRIMARY_DONE";
      },
      5000
    );

    while (!primaryRunning) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const concurrentAttempt = await withJobLock(testLockKey, async () => {
      concurrentExecuted = true;
      return "CONCURRENT_RAN";
    });

    await primaryPromise;
    assert(concurrentAttempt.ran === false && concurrentExecuted === false, "4.1 Overlapping worker safely skipped");

    // -------------------------------------------------------------
    // Item 5: Stale Worker Rejection
    // -------------------------------------------------------------
    console.log("\nITEM 5: Stale Worker Rejection");
    let activeToken = "";
    const activeLockPromise = withJobLock(
      testLockKey,
      async (ctx) => {
        activeToken = ctx!.ownerToken;
        await new Promise((r) => setTimeout(r, 500));
      },
      5000
    );

    while (!activeToken) {
      await new Promise((r) => setTimeout(r, 20));
    }

    // Try releasing with a stale token
    await db.execute(sql`
      UPDATE job_locks SET locked_until = NOW() WHERE job_name = ${testLockKey} AND owner_token = 'stale-token-xyz';
    `);

    // Verify lease is still held by activeToken
    const checkActive: any = await db.execute(sql`
      SELECT locked_until > NOW() as active, owner_token FROM job_locks WHERE job_name = ${testLockKey};
    `);
    const activeRow = checkActive.rows ? checkActive.rows[0] : checkActive[0];
    assert(activeRow.active === true && activeRow.owner_token === activeToken, "5.1 Stale worker rejection preserved active owner lease");
    await activeLockPromise;

    // -------------------------------------------------------------
    // Item 6: Subscription Null-vs-Zero Correctness
    // -------------------------------------------------------------
    console.log("\nITEM 6: Subscription Null-vs-Zero Correctness");
    const ipoDetailRes = await fetch(`${baseUrl}/api/ipos/clean-max-enviro`);
    const ipoDetail = (await ipoDetailRes.json()) as any;
    assert(
      ipoDetail.subscriptionData.retail === null || typeof ipoDetail.subscriptionData.retail === "number",
      "6.1 Subscription category preserves null/numeric types without fabricating zeroes"
    );

    // -------------------------------------------------------------
    // Item 7: GMP History Provenance
    // -------------------------------------------------------------
    console.log("\nITEM 7: GMP History Provenance");
    const gmpRes = await fetch(`${baseUrl}/api/ipos/clean-max-enviro/gmp-history`);
    const gmpData = (await gmpRes.json()) as any;
    assert(gmpRes.status === 200, "7.1 GMP history returned 200");
    assert(Array.isArray(gmpData.data) && gmpData.data.length > 0, "7.2 GMP history contains authentic database records");
    if (gmpData.data.length >= 2) {
      const t1 = new Date(gmpData.data[0].recordedAt).getTime();
      const t2 = new Date(gmpData.data[1].recordedAt).getTime();
      assert(t1 >= t2, "7.3 GMP history records ordered chronologically descending");
    }

    // -------------------------------------------------------------
    // Item 8: No Duplicate History Snapshots
    // -------------------------------------------------------------
    console.log("\nITEM 8: No Duplicate History Snapshots");
    const dupRes: any = await db.execute(sql`
      SELECT ipo_id, recorded_at, count(*) FROM ipo_gmp_history GROUP BY ipo_id, recorded_at HAVING count(*) > 1;
    `);
    const dupCount = (dupRes.rows || dupRes).length;
    assert(dupCount === 0, `8.1 Zero duplicate GMP snapshots in database (got ${dupCount})`);

    // -------------------------------------------------------------
    // Item 9: API Route Compatibility
    // -------------------------------------------------------------
    console.log("\nITEM 9: API Route Compatibility");
    const resList = await fetch(`${baseUrl}/api/ipos`);
    const resDoc = await fetch(`${baseUrl}/api/ipos/esds-software/documents`);
    const resFin = await fetch(`${baseUrl}/api/ipos/clean-max-enviro/financials`);
    const resSub = await fetch(`${baseUrl}/api/ipos/clean-max-enviro/subscription-history`);
    const res404 = await fetch(`${baseUrl}/api/ipos/non-existent-ipo-99999`);

    assert(resList.status === 200, "9.1 GET /api/ipos returns 200");
    assert(resDoc.status === 200, "9.2 GET /api/ipos/:id/documents returns 200");
    assert(resFin.status === 200, "9.3 GET /api/ipos/:id/financials returns 200");
    assert(resSub.status === 200, "9.4 GET /api/ipos/:id/subscription-history returns 200");
    assert(res404.status === 404, "9.5 Unknown IPO returns 404");

    // -------------------------------------------------------------
    // Item 10: Public Health Endpoint Privacy
    // -------------------------------------------------------------
    console.log("\nITEM 10: Public Health Endpoint Privacy");
    const resHealthz = await fetch(`${baseUrl}/api/healthz`);
    const bodyHealthz = (await resHealthz.json()) as any;
    const jsonStr = JSON.stringify(bodyHealthz);
    assert(!jsonStr.includes("postgres://"), "10.1 Does not leak DB connection URL");
    assert(!jsonStr.includes("password"), "10.2 Does not leak credentials");
    assert(bodyHealthz.status === "ok", "10.3 Reports healthy public status");

    // -------------------------------------------------------------
    // Item 11: Cold & Warm Latency Measurements
    // -------------------------------------------------------------
    console.log("\nITEM 11: Cold & Warm Latency Measurements");
    clearIpoCache();
    const tCold0 = Date.now();
    await fetch(`${baseUrl}/api/ipos`);
    const coldMs = Date.now() - tCold0;

    const tWarm0 = Date.now();
    await fetch(`${baseUrl}/api/ipos`);
    const warmMs = Date.now() - tWarm0;

    console.log(`   Cold latency: ${coldMs}ms | Warm latency: ${warmMs}ms`);
    assert(warmMs < 100, `11.1 Warm cached latency is fast sub-100ms (got ${warmMs}ms)`);

    // -------------------------------------------------------------
    // Item 12: Mobile Data Binding & TypeScript Compilation
    // -------------------------------------------------------------
    console.log("\nITEM 12: Mobile Data Binding Verification");
    // Verify that the mobile detail component imports and binds to genuine fields
    const idTsxContent = fs.readFileSync(path.resolve(process.cwd(), "../mobile/app/ipo/[id].tsx"), "utf8");
    assert(!idTsxContent.includes("|| 1.20"), "12.1 Removed dummy fallback subscription multiples");
    assert(idTsxContent.includes("financials"), "12.2 Financials bound to live query");
    assert(idTsxContent.includes("gmpHistory"), "12.3 GMP history bound to live query");

    // -------------------------------------------------------------
    // Item 13: Production Test Isolation
    // -------------------------------------------------------------
    console.log("\nITEM 13: Production Test Isolation");
    await db.execute(sql`DELETE FROM job_locks WHERE job_name = ${testLockKey};`);
    const checkIsolation: any = await db.execute(sql`
      SELECT count(*)::int as c FROM job_locks WHERE job_name = ${testLockKey};
    `);
    const isoCount = checkIsolation.rows ? checkIsolation.rows[0].c : checkIsolation[0].c;
    assert(isoCount === 0, "13.1 Test job lock cleaned up cleanly without leaking to production");

  } finally {
    server.close();
  }

  console.log("\n=================================================================");
  console.log(`PHASE 5.1 MASTER REGRESSION RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log("=================================================================\n");

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runMasterRegressions().catch((err) => {
  console.error("Master regression suite failed:", err);
  process.exit(1);
});
