import "../loadEnv";
import {
  db,
  withTransaction,
  companiesTable,
  iposTable,
  companyLogosTable,
  companyAliasesTable,
  companyDomainHistoryTable,
  companyDomainCandidatesTable,
} from "@workspace/db";
import { eq, sql, inArray, or, isNotNull } from "drizzle-orm";
import fs from "fs";
import path from "path";

async function cleanTestContamination() {
  console.log("================================================================================");
  console.log("BATCH 3: TRANSACTIONAL CLEANUP OF TEST FIXTURE CONTAMINATION");
  console.log("================================================================================\n");

  const testCompanyIds = [
    "test-comp-logo-inval-1791614980346",
    "test-comp-resume-1791614980835",
  ];

  const testHistoryCompanyIds = [
    ...testCompanyIds,
    "non-existent-comp-id-99999",
  ];

  // 1. Inspect all dependent references
  console.log("1. INSPECTING DEPENDENT REFERENCES:");
  const referencingIpos = await db
    .select({ id: iposTable.id, name: iposTable.name, companyId: iposTable.companyId })
    .from(iposTable)
    .where(inArray(iposTable.companyId, testCompanyIds));

  const referencingLogos = await db
    .select({ id: companyLogosTable.id, companyId: companyLogosTable.companyId })
    .from(companyLogosTable)
    .where(inArray(companyLogosTable.companyId, testCompanyIds));

  const referencingAliases = await db
    .select({ id: companyAliasesTable.id, companyId: companyAliasesTable.companyId })
    .from(companyAliasesTable)
    .where(inArray(companyAliasesTable.companyId, testCompanyIds));

  const referencingCandidates = await db
    .select({ id: companyDomainCandidatesTable.id, companyId: companyDomainCandidatesTable.companyId })
    .from(companyDomainCandidatesTable)
    .where(inArray(companyDomainCandidatesTable.companyId, testCompanyIds));

  const targetHistoryRows = await db
    .select()
    .from(companyDomainHistoryTable)
    .where(inArray(companyDomainHistoryTable.companyId, testHistoryCompanyIds));

  const targetCompanyRows = await db
    .select()
    .from(companiesTable)
    .where(inArray(companiesTable.id, testCompanyIds));

  console.log(`- Referencing IPOs:       ${referencingIpos.length} (Expected: 0)`);
  console.log(`- Referencing Logos:      ${referencingLogos.length}`);
  console.log(`- Referencing Aliases:    ${referencingAliases.length}`);
  console.log(`- Referencing Candidates: ${referencingCandidates.length}`);
  console.log(`- Target History Rows:    ${targetHistoryRows.length} (Expected: 4)`);
  console.log(`- Target Company Rows:    ${targetCompanyRows.length} (Expected: 2)\n`);

  if (referencingIpos.length > 0) {
    throw new Error("SAFETY ABORT: Real IPO records point to test company IDs! Manual review required.");
  }

  // 2. Persist cleanup audit manifest outside affected tables
  const manifestDir = path.resolve(__dirname, "../../storage/backups");
  if (!fs.existsSync(manifestDir)) fs.mkdirSync(manifestDir, { recursive: true });
  const manifestFile = path.join(manifestDir, `cleanup_manifest_fixtures_${Date.now()}.json`);

  const manifest = {
    executedAt: new Date().toISOString(),
    purpose: "Transactional purge of test fixtures leaked during Phase 2/3 regression runs",
    targets: {
      companies: targetCompanyRows,
      history: targetHistoryRows,
      logos: referencingLogos,
      candidates: referencingCandidates,
    },
  };

  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), "utf8");
  console.log(`2. PRESERVED AUDIT MANIFEST: ${manifestFile}\n`);

  // 3. Perform Transactional Cleanup
  console.log("3. EXECUTING ATOMIC TRANSACTIONAL CLEANUP...");
  await withTransaction(async (tx) => {
    // Delete candidates
    if (referencingCandidates.length > 0) {
      await tx
        .delete(companyDomainCandidatesTable)
        .where(inArray(companyDomainCandidatesTable.companyId, testCompanyIds));
    }

    // Delete logos
    if (referencingLogos.length > 0) {
      await tx
        .delete(companyLogosTable)
        .where(inArray(companyLogosTable.companyId, testCompanyIds));
    }

    // Delete history rows
    await tx
      .delete(companyDomainHistoryTable)
      .where(inArray(companyDomainHistoryTable.companyId, testHistoryCompanyIds));

    // Delete company rows
    await tx
      .delete(companiesTable)
      .where(inArray(companiesTable.id, testCompanyIds));
  });

  console.log("  ✅ Transaction committed successfully!\n");

  // 4. Verify Post-Cleanup Database Integrity Metrics
  console.log("4. VERIFYING POST-CLEANUP METRICS:");
  const [newCompCount] = await db.select({ count: sql<number>`count(*)` }).from(companiesTable);
  const [newIpoCount] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);
  const [newVerifiedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));
  const [newPopulatedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(isNotNull(companiesTable.companyDomain));

  const remainingTestComps = await db
    .select()
    .from(companiesTable)
    .where(
      or(
        sql`id LIKE 'test-%'`,
        sql`id LIKE 'comp-test%'`,
        sql`legal_name ILIKE '%test%'`
      )
    );

  const remainingTestHistories = await db
    .select()
    .from(companyDomainHistoryTable)
    .where(
      or(
        sql`company_id LIKE 'test-%'`,
        sql`company_id LIKE 'non-existent%'`
      )
    );

  console.log(`- Total Companies:     ${newCompCount.count} (Was 590, Target: 588)`);
  console.log(`- Total IPOs:          ${newIpoCount.count} (Must remain 282)`);
  console.log(`- Verified Domains:    ${newVerifiedCount.count} (Was 10, Target: 8)`);
  console.log(`- Populated Domains:   ${newPopulatedCount.count} (Was 260, Target: 258)`);
  console.log(`- Remaining Test Rows: ${remainingTestComps.length} in companies, ${remainingTestHistories.length} in history`);

  if (
    Number(newCompCount.count) !== 588 ||
    Number(newIpoCount.count) !== 282 ||
    Number(newVerifiedCount.count) !== 8 ||
    Number(newPopulatedCount.count) !== 258 ||
    remainingTestComps.length !== 0 ||
    remainingTestHistories.length !== 0
  ) {
    throw new Error("Metric mismatch after fixture cleanup!");
  }

  console.log("\n✅ BATCH 3 TEST CONTAMINATION CLEANUP COMPLETE & VERIFIED!");
  process.exit(0);
}

cleanTestContamination().catch((err) => {
  console.error("Batch 3 cleanup failed:", err);
  process.exit(1);
});
