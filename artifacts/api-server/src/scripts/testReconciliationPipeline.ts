import "../loadEnv";
import assert from "assert";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { IpoPipelineReconciliationService } from "../services/IpoPipelineReconciliationService";
import { CompanyRepository } from "../services/companyRepository";
import { withJobLock } from "../lib/jobLock";

async function testNamedTargetBombayCoated() {
  console.log("\nTEST 1: Target IPO: Bombay Coated and Special Steels...");
  const outcome = await IpoPipelineReconciliationService.reconcileIpo("bombay-coated-and-specia", { dryRun: true });

  assert.strictEqual(outcome.ipoId, "bombay-coated-and-specia");
  assert.strictEqual(outcome.companyId, "comp-bombay-coated-and-specia");
  assert.strictEqual(outcome.pipelineStatus, "ready");
  assert.strictEqual(outcome.domainVerified, true);
  assert.strictEqual(outcome.extractedDomain, "bcsspl.in");
  assert.ok(outcome.logoUrl?.includes("comp-bombay-coated-and-specia"), "Must have stored logo URL");

  console.log(`  ✓ Canonical company mapped: ${outcome.companyId}`);
  console.log(`  ✓ Verified document & domain resolved: ${outcome.extractedDomain} (${outcome.logoUrl})`);
}

async function testNamedTargetMKSons() {
  console.log("\nTEST 2: Target IPO: M.K.Sons Fine Jewels...");
  const outcome = await IpoPipelineReconciliationService.reconcileIpo("m-k-sons-fine-jewels", { dryRun: true });

  assert.strictEqual(outcome.ipoId, "m-k-sons-fine-jewels");
  assert.strictEqual(outcome.companyId, "comp-m-k-sons-fine-jewels");
  assert.strictEqual(outcome.pipelineStatus, "ready");
  assert.strictEqual(outcome.domainVerified, true);
  assert.strictEqual(outcome.extractedDomain, "mkjewels.in");
  assert.ok(outcome.logoUrl?.includes("comp-m-k-sons-fine-jewels"), "Must have stored logo URL");

  console.log(`  ✓ Canonical company mapped: ${outcome.companyId}`);
  console.log(`  ✓ Verified document & domain resolved: ${outcome.extractedDomain} (${outcome.logoUrl})`);
}

async function testVerifiedCompanyPipeline() {
  console.log("\nTEST 3: Target IPO: Amagi Media Labs (Verified Corporate Filing)...");
  const outcome = await IpoPipelineReconciliationService.reconcileIpo("amagi-media-labs", { dryRun: true });

  assert.strictEqual(outcome.ipoId, "amagi-media-labs");
  assert.ok(outcome.companyId?.includes("amagi"));
  assert.strictEqual(outcome.domainVerified, true);
  assert.ok(outcome.logoUrl?.includes("comp-amagi-media-labs") || outcome.logoUrl?.includes("amagi"));
  assert.strictEqual(outcome.pipelineStatus, "ready");

  console.log(`  ✓ Pipeline completed to READY: ${outcome.logoUrl} (Verified Domain: ${outcome.extractedDomain})`);
}

async function testKeysetPaginationOver50() {
  console.log("\nTEST 4: Keyset pagination across > 50 candidates...");

  try {
    await db.execute(sql`UPDATE job_locks SET locked_until = NOW() WHERE job_name = 'ipo_pipeline_reconciliation'`);
  } catch {}

  // Batch 1: Limit 30
  const batch1 = await IpoPipelineReconciliationService.runBatchReconciliation({
    dryRun: true,
    limit: 30,
  });

  assert.strictEqual(batch1.totalExamined, 30, "Batch 1 must return exactly 30 items");
  assert.ok(batch1.nextCursor, "Batch 1 must return nextCursor for pagination");

  // Batch 2: Limit 30 starting from nextCursor
  const batch2 = await IpoPipelineReconciliationService.runBatchReconciliation({
    dryRun: true,
    limit: 30,
    cursor: batch1.nextCursor!,
  });

  assert.strictEqual(batch2.totalExamined, 30, "Batch 2 must return exactly 30 items");

  // Verify no overlap between batch 1 and batch 2
  const ids1 = new Set(batch1.sampleOutcomes.map(o => o.ipoId));
  const overlap = batch2.sampleOutcomes.filter(o => ids1.has(o.ipoId));
  assert.strictEqual(overlap.length, 0, "No duplicate items allowed between keyset pages");

  console.log(`  ✓ Paged through ${batch1.totalExamined + batch2.totalExamined} items across 2 keyset batches with zero overlap.`);
}

async function testRepeatedExecutionUnderAdvisoryLock() {
  console.log("\nTEST 5: Repeated execution under distributed advisory lock...");

  let parallelBlocked = false;
  const lockPromise = withJobLock("ipo_pipeline_reconciliation", async () => {
    // Hold lock for 1.5 seconds
    await new Promise(r => setTimeout(r, 1500));
    return "lock_held";
  });

  // Attempt concurrent batch execution while lock is held
  await new Promise(r => setTimeout(r, 200));
  const parallelResult = await IpoPipelineReconciliationService.runBatchReconciliation({
    dryRun: true,
    limit: 5,
  });

  if (parallelResult.totalExamined === 0) {
    parallelBlocked = true;
  }

  await lockPromise;
  assert.strictEqual(parallelBlocked, true, "Concurrent job must be safely skipped by advisory lock");
  console.log("  ✓ Parallel execution safely rejected by PostgreSQL advisory lock.");
}

async function testManualLockOverride() {
  console.log("\nTEST 6: Manual lock override preserved...");
  const mockIpoId = "test-manual-override-ipo";
  const mockCompId = "comp-test-manual-override";

  try {
    await db.insert(companiesTable).values({
      id: mockCompId,
      legalName: "Manual Locked Enterprise Limited",
      displayName: "Manual Locked Enterprise",
      normalizedName: "manuallockedenterprise",
      manualDomainLocked: true,
      manualCompanyDomain: "manual-locked.in",
      manualLogoLocked: true,
      logoUrl: "https://custom-cdn.example/manual-logo.png",
      domainVerified: true,
      domainConfidence: 100,
    }).onConflictDoNothing();

    await db.insert(iposTable).values({
      id: mockIpoId,
      name: "Manual Locked Enterprise Limited",
      companyId: mockCompId,
      status: "upcoming",
      source: "Manual",
    }).onConflictDoNothing();

    const outcome = await IpoPipelineReconciliationService.reconcileIpo(mockIpoId, { dryRun: true });

    assert.strictEqual(outcome.pipelineStatus, "ready");
    assert.strictEqual(outcome.pipelineReason, "manual_locked");
    assert.strictEqual(outcome.logoUrl, "https://custom-cdn.example/manual-logo.png");

    console.log("  ✓ Manual lock strictly preserved; automated overwrite blocked.");
  } finally {
    await db.delete(iposTable).where(eq(iposTable.id, mockIpoId));
    await db.delete(companiesTable).where(eq(companiesTable.id, mockCompId));
  }
}

async function runTestSuite() {
  console.log("==========================================================================");
  console.log("IPO-MINT RECONCILIATION PIPELINE TEST SUITE");
  console.log("==========================================================================");

  await testNamedTargetBombayCoated();
  await testNamedTargetMKSons();
  await testVerifiedCompanyPipeline();
  await testKeysetPaginationOver50();
  await testRepeatedExecutionUnderAdvisoryLock();
  await testManualLockOverride();

  console.log("\n==========================================================================");
  console.log("ALL 6 RECONCILIATION PIPELINE TESTS PASSED SUCCESSFULLY!");
  console.log("==========================================================================");
}

runTestSuite().catch(err => {
  console.error("Test suite failed:", err);
  process.exit(1);
});

