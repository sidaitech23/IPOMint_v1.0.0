import "../loadEnv";
import {
  db,
  withTransaction,
  companiesTable,
  iposTable,
  companyDomainHistoryTable,
  companyLogosTable,
} from "@workspace/db";
import { CompanyRepository } from "../services/companyRepository";
import { eq, sql } from "drizzle-orm";

async function testTransactions() {
  console.log("================================================================================");
  console.log("BATCH 2: TRANSACTIONAL REPOSITORY VERIFICATION & INJECTED FAILURES");
  console.log("================================================================================\n");

  const testCompId = `test-comp-tx-${Date.now()}`;
  const testIpoId = `test-ipo-tx-${Date.now()}`;

  // 1. Setup isolated test record
  await db.insert(companiesTable).values({
    id: testCompId,
    legalName: "Transactional Test Corp",
    displayName: "Transactional Test Corp",
    normalizedName: "transactionaltestcorp",
    companyDomain: null,
    domainVerified: false,
    domainConfidence: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await db.insert(iposTable).values({
    id: testIpoId,
    name: "Transactional Test Corp IPO",
    companyId: testCompId,
    status: "upcoming",
  });

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Non-existent company fails fast with ZERO history inserts
    // -------------------------------------------------------------------------
    console.log("Test 1: Non-existent company validation...");
    let caughtNonExistent = false;
    const histCountBefore = await db
      .select({ count: sql<number>`count(*)` })
      .from(companyDomainHistoryTable);

    try {
      await CompanyRepository.saveCompanyDomain(
        "non-existent-comp-should-fail-999",
        "example.com",
        "https://example.com",
        "TEST",
        90,
        true
      );
    } catch (err: any) {
      if (err.message.includes("Company record not found")) {
        caughtNonExistent = true;
      }
    }

    const histCountAfter = await db
      .select({ count: sql<number>`count(*)` })
      .from(companyDomainHistoryTable);

    const test1Passed = caughtNonExistent && histCountBefore[0].count === histCountAfter[0].count;
    console.log(`  -> Non-existent rejected without history leak: ${test1Passed ? "✅ PASS" : "❌ FAIL"}`);
    if (!test1Passed) throw new Error("Test 1 failed: history leaked on non-existent company!");

    // -------------------------------------------------------------------------
    // TEST 2: Injected failure rollback after history insert
    // -------------------------------------------------------------------------
    console.log("\nTest 2: Rollback verification on failure after history insert...");
    let caughtInjected1 = false;
    try {
      await withTransaction(async (tx) => {
        // Step 1: Insert history
        await tx.insert(companyDomainHistoryTable).values({
          id: `dom-hist-injected-1-${Date.now()}`,
          companyId: testCompId,
          oldDomain: null,
          newDomain: "fail1.com",
          newSource: "TEST",
          confidence: 85,
          reason: "Injected failure 1",
          changedAt: new Date(),
        });

        // Step 2: Inject failure
        throw new Error("SIMULATED_FAILURE_AFTER_HISTORY");
      });
    } catch (err: any) {
      if (err.message === "SIMULATED_FAILURE_AFTER_HISTORY") caughtInjected1 = true;
    }

    const [leakedHist1] = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(sql`id LIKE 'dom-hist-injected-1%'`);

    const test2Passed = caughtInjected1 && !leakedHist1;
    console.log(`  -> History rolled back completely: ${test2Passed ? "✅ PASS" : "❌ FAIL"}`);
    if (!test2Passed) throw new Error("Test 2 failed: partial state survived rollback!");

    // -------------------------------------------------------------------------
    // TEST 3: Injected failure rollback after company update
    // -------------------------------------------------------------------------
    console.log("\nTest 3: Rollback verification on failure after company update...");
    let caughtInjected2 = false;
    try {
      await withTransaction(async (tx) => {
        // Step 1: Update company
        await tx
          .update(companiesTable)
          .set({ companyDomain: "fail2.com", domainVerified: true })
          .where(eq(companiesTable.id, testCompId));

        // Step 2: Inject failure before commit
        throw new Error("SIMULATED_FAILURE_AFTER_COMPANY_UPDATE");
      });
    } catch (err: any) {
      if (err.message === "SIMULATED_FAILURE_AFTER_COMPANY_UPDATE") caughtInjected2 = true;
    }

    const [compCheck] = await db
      .select()
      .from(companiesTable)
      .where(eq(companiesTable.id, testCompId));

    const test3Passed = caughtInjected2 && compCheck.companyDomain === null && !compCheck.domainVerified;
    console.log(`  -> Company update rolled back completely: ${test3Passed ? "✅ PASS" : "❌ FAIL"}`);
    if (!test3Passed) throw new Error("Test 3 failed: company update survived rollback!");

    // -------------------------------------------------------------------------
    // TEST 4: Successful atomic multi-table commit
    // -------------------------------------------------------------------------
    console.log("\nTest 4: Successful atomic multi-table commit...");
    await CompanyRepository.saveCompanyDomain(
      testCompId,
      "transactionaltest.com",
      "https://transactionaltest.com",
      "RHP",
      95,
      true,
      "Successful Atomic Test"
    );

    const [persistedComp] = await db
      .select()
      .from(companiesTable)
      .where(eq(companiesTable.id, testCompId));

    const [persistedIpo] = await db
      .select()
      .from(iposTable)
      .where(eq(iposTable.id, testIpoId));

    const [persistedHist] = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, testCompId));

    const test4Passed =
      persistedComp.companyDomain === "transactionaltest.com" &&
      persistedComp.domainVerified === true &&
      persistedIpo.companyDomain === "transactionaltest.com" &&
      persistedHist.newDomain === "transactionaltest.com";

    console.log(`  -> Atomic update across companies, ipos, and history: ${test4Passed ? "✅ PASS" : "❌ FAIL"}`);
    if (!test4Passed) throw new Error("Test 4 failed: atomic commit failed to synchronize tables!");

    // -------------------------------------------------------------------------
    // TEST 5: Idempotency of identical requests
    // -------------------------------------------------------------------------
    console.log("\nTest 5: Idempotent execution (zero redundant history rows)...");
    const histBefore = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, testCompId));

    // Repeat identical call
    await CompanyRepository.saveCompanyDomain(
      testCompId,
      "transactionaltest.com",
      "https://transactionaltest.com",
      "RHP",
      95,
      true,
      "Repeated Identical Call"
    );

    const histAfter = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, testCompId));

    const test5Passed = histBefore.length === histAfter.length;
    console.log(`  -> Idempotent history count preserved: ${test5Passed ? "✅ PASS" : "❌ FAIL"}`);
    if (!test5Passed) throw new Error("Test 5 failed: history count changed on identical call!");

    console.log("\n✅ ALL 5 TRANSACTION & ATOMICITY TESTS PASSED!");
  } finally {
    // Clean up test rows
    await db.delete(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));
    await db.delete(iposTable).where(eq(iposTable.id, testIpoId));
    await db.delete(companiesTable).where(eq(companiesTable.id, testCompId));
  }

  process.exit(0);
}

testTransactions().catch((err) => {
  console.error("Batch 2 test failed:", err);
  process.exit(1);
});
