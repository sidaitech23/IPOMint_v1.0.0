import "../loadEnv";
import {
  db,
  withTransaction,
  companiesTable,
  iposTable,
  ipoDocumentsTable,
  companyDomainHistoryTable,
  companyLogosTable,
} from "@workspace/db";
import { CompanyRepository } from "../services/companyRepository";
import { upsertIpos } from "../collectors/ipoAggregator";
import { eq, sql } from "drizzle-orm";

interface TestCaseResult {
  id: number;
  name: string;
  passed: boolean;
  message: string;
}

const testResults: TestCaseResult[] = [];

function assertTest(condition: boolean, id: number, name: string, message: string) {
  if (condition) {
    console.log(`✅ [PASS] Test ${id}: ${name}`);
    testResults.push({ id, name, passed: true, message: "OK" });
  } else {
    console.error(`❌ [FAIL] Test ${id}: ${name} — ${message}`);
    testResults.push({ id, name, passed: false, message });
  }
}

async function runRegressionSuite() {
  console.log("================================================================================");
  console.log("PHASE 3.2 TASK 9 — REGRESSION VERIFICATION SUITE (12 TEST CASES)");
  console.log("================================================================================\n");

  const testCompId = `test-comp-reg-${Date.now()}`;
  const testIpoId = `test-ipo-reg-${Date.now()}`;

  // Isolated test fixture setup
  await withTransaction(async (tx) => {
    await tx.insert(companiesTable).values({
      id: testCompId,
      legalName: "Regression Isolation Corp",
      displayName: "Regression Isolation Corp",
      normalizedName: `regisolationcorp${Date.now()}`,
      companyDomain: null,
      domainVerified: false,
      domainConfidence: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await tx.insert(iposTable).values({
      id: testIpoId,
      name: "Regression Isolation Corp IPO",
      companyId: testCompId,
      status: "upcoming",
    });
  });

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Transaction commit
    // -------------------------------------------------------------------------
    await CompanyRepository.saveCompanyDomain(
      testCompId,
      "regisolation.com",
      "https://regisolation.com",
      "RHP",
      95,
      true,
      "Test 1 Commit Verification"
    );

    const [comp1] = await db.select().from(companiesTable).where(eq(companiesTable.id, testCompId));
    const [ipo1] = await db.select().from(iposTable).where(eq(iposTable.id, testIpoId));
    const [hist1] = await db.select().from(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));

    assertTest(
      comp1?.companyDomain === "regisolation.com" &&
        comp1?.domainVerified === true &&
        ipo1?.companyDomain === "regisolation.com" &&
        hist1?.newDomain === "regisolation.com",
      1,
      "Transaction commit",
      "Atomic commit failed to persist across companies, ipos, and history"
    );

    // -------------------------------------------------------------------------
    // TEST 2: Transaction rollback
    // -------------------------------------------------------------------------
    let rollbackSuccess = false;
    try {
      await withTransaction(async (tx) => {
        await tx.insert(companyDomainHistoryTable).values({
          id: `dom-hist-rollback-${Date.now()}`,
          companyId: testCompId,
          oldDomain: "regisolation.com",
          newDomain: "should-rollback.com",
          newSource: "TEST",
          confidence: 80,
          reason: "Rollback Test",
          changedAt: new Date(),
        });
        throw new Error("DELIBERATE_ROLLBACK_INJECTION");
      });
    } catch (e: any) {
      if (e.message === "DELIBERATE_ROLLBACK_INJECTION") rollbackSuccess = true;
    }

    const [leakedHist] = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.newDomain, "should-rollback.com"));

    assertTest(
      rollbackSuccess && !leakedHist,
      2,
      "Transaction rollback",
      "Transaction did not roll back; partial record leaked into database"
    );

    // -------------------------------------------------------------------------
    // TEST 3: Concurrent domain updates & locking
    // -------------------------------------------------------------------------
    let concurrentPass = true;
    try {
      await Promise.all([
        CompanyRepository.saveCompanyDomain(testCompId, "regisolation.com", "https://regisolation.com", "RHP", 95, true, "Concurrent 1"),
        CompanyRepository.saveCompanyDomain(testCompId, "regisolation.com", "https://regisolation.com", "RHP", 95, true, "Concurrent 2"),
      ]);
    } catch {
      concurrentPass = false;
    }

    assertTest(
      concurrentPass,
      3,
      "Concurrent domain updates",
      "Concurrent saveCompanyDomain calls resulted in deadlock or unhandled race condition"
    );

    // -------------------------------------------------------------------------
    // TEST 4: Duplicate history prevention
    // -------------------------------------------------------------------------
    const histBefore = await db.select().from(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));
    // Repeat identical save
    await CompanyRepository.saveCompanyDomain(testCompId, "regisolation.com", "https://regisolation.com", "RHP", 95, true, "Idempotent Repeat");
    const histAfter = await db.select().from(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));

    assertTest(
      histBefore.length === histAfter.length,
      4,
      "Duplicate history prevention",
      `History count changed from ${histBefore.length} to ${histAfter.length} on identical update`
    );

    // -------------------------------------------------------------------------
    // TEST 5: Production test isolation
    // -------------------------------------------------------------------------
    let nonExistentRejected = false;
    try {
      await CompanyRepository.saveCompanyDomain("non-existent-comp-test-999", "leak.com", "https://leak.com", "TEST", 85, true);
    } catch (e: any) {
      if (e.message.includes("Company record not found")) nonExistentRejected = true;
    }

    const leakedNonExistentHist = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, "non-existent-comp-test-999"));

    assertTest(
      nonExistentRejected && leakedNonExistentHist.length === 0,
      5,
      "Production test isolation",
      "Non-existent company was not rejected or leaked history rows"
    );

    // -------------------------------------------------------------------------
    // TEST 6: Test fixture cleanup verification
    // -------------------------------------------------------------------------
    const leakedComps = await db.execute(sql`
      SELECT count(*)::int as cnt
      FROM companies
      WHERE id IN ('test-comp-logo-inval-1791614980346', 'test-comp-resume-1791614980835')
    `);
    const leakedHistories = await db.execute(sql`
      SELECT count(*)::int as cnt
      FROM company_domain_history
      WHERE company_id IN ('test-comp-logo-inval-1791614980346', 'test-comp-resume-1791614980835', 'non-existent-comp-id-99999')
    `);

    assertTest(
      (leakedComps.rows[0] as any).cnt === 0 && (leakedHistories.rows[0] as any).cnt === 0,
      6,
      "Test fixture cleanup",
      "Previously leaked test fixtures remain in production database"
    );

    // -------------------------------------------------------------------------
    // TEST 7: Detached IPO repair
    // -------------------------------------------------------------------------
    const detachedRes = await db.execute(sql`
      SELECT count(*)::int as cnt
      FROM ipos i
      LEFT JOIN companies c ON i.company_id = c.id
      WHERE i.company_id IS NOT NULL AND c.id IS NULL
    `);
    const [moneyviewIpo] = await db.select().from(iposTable).where(eq(iposTable.id, "moneyview"));
    const [acmeIpo] = await db.select().from(iposTable).where(eq(iposTable.id, "sme-acme-india-industries"));

    assertTest(
      (detachedRes.rows[0] as any).cnt === 0 &&
        moneyviewIpo?.companyId === "comp-moneyview" &&
        acmeIpo?.companyId === "comp-acme-india-industries",
      7,
      "Detached IPO repair",
      "Detached IPO records remain or Moneyview/Acme are not linked to canonical companies"
    );

    // -------------------------------------------------------------------------
    // TEST 8: Duplicate company reconciliation
    // -------------------------------------------------------------------------
    const dupsRes = await db.execute(sql`
      SELECT count(*)::int as cnt
      FROM (
        SELECT normalized_name
        FROM companies
        WHERE normalized_name IS NOT NULL AND normalized_name != ''
        GROUP BY normalized_name
        HAVING count(*) > 1
      ) d
    `);

    assertTest(
      (dupsRes.rows[0] as any).cnt === 0,
      8,
      "Duplicate company reconciliation",
      "Duplicate companies still exist in companies table"
    );

    // -------------------------------------------------------------------------
    // TEST 9: Verified domain preservation
    // -------------------------------------------------------------------------
    const [sbiBefore] = await db.select().from(companiesTable).where(eq(companiesTable.id, "comp-sbi-funds-management"));
    // Attempt weaker overwrite
    await CompanyRepository.saveCompanyDomain(
      "comp-sbi-funds-management",
      "sbimf-weak-guess.com",
      "https://sbimf-weak-guess.com",
      "GUESSED_SEARCH",
      40,
      false,
      "Weak Overwrite Attempt"
    );
    const [sbiAfter] = await db.select().from(companiesTable).where(eq(companiesTable.id, "comp-sbi-funds-management"));

    assertTest(
      sbiBefore.companyDomain === "sbimf.com" &&
        sbiAfter.companyDomain === "sbimf.com" &&
        sbiAfter.domainVerified === true,
      9,
      "Verified domain preservation",
      "Verified domain was overwritten by a weaker candidate"
    );

    // -------------------------------------------------------------------------
    // TEST 10: Technocraft evidence validation
    // -------------------------------------------------------------------------
    const [technoComp] = await db.select().from(companiesTable).where(eq(companiesTable.id, "comp-technocraft-ventures"));
    const [technoDoc] = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, "technocraft-ventures"));

    assertTest(
      technoComp?.companyDomain === "technocraftventures.com" &&
        technoComp?.domainVerified === true &&
        technoDoc?.documentType === "DRHP" &&
        technoDoc?.source === "BSE",
      10,
      "Technocraft evidence validation",
      "Technocraft Ventures evidence is not backed by official BSE DRHP"
    );

    // -------------------------------------------------------------------------
    // TEST 11: Existing logo manual override preservation
    // -------------------------------------------------------------------------
    // Set manual lock on test company
    await db.update(companiesTable).set({ manualDomainLocked: true }).where(eq(companiesTable.id, testCompId));
    await CompanyRepository.saveCompanyDomain(testCompId, "different.com", "https://different.com", "RHP", 99, true, "Attempt locked overwrite");
    const [lockedComp] = await db.select().from(companiesTable).where(eq(companiesTable.id, testCompId));

    assertTest(
      lockedComp.companyDomain === "regisolation.com",
      11,
      "Existing logo manual override preservation",
      "Manual domain lock was violated by automatic updater"
    );

    // -------------------------------------------------------------------------
    // TEST 12: Full IPO aggregator sync without record deletion
    // -------------------------------------------------------------------------
    const [iposBeforeCount] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);
    const upsertRes = await upsertIpos([], "empty-provider-regression-test");
    const [iposAfterCount] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);

    assertTest(
      Number(iposBeforeCount.count) === Number(iposAfterCount.count) &&
        upsertRes.inserted === 0 &&
        upsertRes.updated === 0,
      12,
      "Full IPO aggregator sync without record deletion",
      "Empty provider sync caused record deletion or unexpected mutation"
    );
  } finally {
    // Clean up test fixture atomically
    await withTransaction(async (tx) => {
      await tx.delete(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));
      await tx.delete(iposTable).where(eq(iposTable.id, testIpoId));
      await tx.delete(companiesTable).where(eq(companiesTable.id, testCompId));
    });
  }

  console.log("\n================================================================================");
  console.log("REGRESSION SUITE RESULTS SUMMARY");
  console.log("================================================================================\n");

  const passed = testResults.filter((t) => t.passed).length;
  const failed = testResults.filter((t) => !t.passed).length;
  console.log(`Total Tests: ${testResults.length}`);
  console.log(`Passed:      ${passed}`);
  console.log(`Failed:      ${failed}\n`);

  if (failed > 0) {
    console.error("Some regression tests failed!");
    process.exit(1);
  } else {
    console.log("ALL 12 REGRESSION TESTS PASSED! ✅\n");
    process.exit(0);
  }
}

runRegressionSuite().catch((err) => {
  console.error("Regression suite exception:", err);
  process.exit(1);
});
