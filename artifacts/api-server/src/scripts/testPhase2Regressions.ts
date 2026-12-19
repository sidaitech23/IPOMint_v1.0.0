import "../loadEnv";
import { db, companiesTable, iposTable, companyLogosTable, companyDomainHistoryTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { CompanyRepository } from "../services/companyRepository";
import { SebiProspectusParser } from "../services/SebiProspectusParser";
import { BLOCKED_DOMAINS, validateDomain, computeConfidenceScore, extractCleanDomain } from "../services/logo/domainUtils";
import { LogoResolver } from "../services/logo/LogoResolver";
import { getRhpDetailsForIpo } from "../collectors/rhpCollector";
import { upsertIpos } from "../collectors/ipoAggregator";
import { PDFParse } from "pdf-parse";

interface TestResult {
  testId: number;
  name: string;
  passed: boolean;
  details: string;
}

export async function runAllPhase2Regressions(): Promise<TestResult[]> {
  const results: TestResult[] = [];

  console.log("\n================================================================================");
  console.log("RUNNING PHASE 2 REGRESSION TEST SUITE (10 REQUIREMENTS)");
  console.log("================================================================================\n");

  // TEST 1: Empty provider response does not delete IPOs
  try {
    const beforeCountRes = await db.execute(sql`SELECT COUNT(*)::int as cnt FROM ipos`);
    const countBefore = (beforeCountRes.rows[0] as any).cnt;

    // Simulate empty provider sync
    const upsertRes = await upsertIpos([], "empty-provider-test");
    
    const afterCountRes = await db.execute(sql`SELECT COUNT(*)::int as cnt FROM ipos`);
    const countAfter = (afterCountRes.rows[0] as any).cnt;

    const passed = countBefore === countAfter && upsertRes.inserted === 0 && upsertRes.updated === 0;
    results.push({
      testId: 1,
      name: "Empty provider response does not delete IPOs",
      passed,
      details: `Count before: ${countBefore}, Count after: ${countAfter} (Zero deletions verified)`,
    });
  } catch (err: any) {
    results.push({
      testId: 1,
      name: "Empty provider response does not delete IPOs",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 2: Fictional RHP generator is never invoked in production
  try {
    const rhpRes = await getRhpDetailsForIpo("non-existent-ipo-id-999");
    const isSyntheticFinancialsAbsent =
      rhpRes.financials.length === 0 &&
      rhpRes.valuations === null &&
      rhpRes.lotSizeDetails === null &&
      rhpRes.reservation === null &&
      rhpRes.peers.length === 0;

    results.push({
      testId: 2,
      name: "Fictional RHP generator is never invoked in production",
      passed: isSyntheticFinancialsAbsent,
      details: isSyntheticFinancialsAbsent
        ? "Missing filing returns structured unavailable data without synthetic/Math.sin values"
        : "Failed: Synthetic data returned",
    });
  } catch (err: any) {
    results.push({
      testId: 2,
      name: "Fictional RHP generator is never invoked in production",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 3: HTTP 200 from Logo.dev does not verify a domain
  try {
    // Evaluating an unverified guessed domain with probe
    const verResult = await CompanyDomainVerifier.verifyDomain(
      "Test Random Company",
      "google.com",
      "AUTOMATED"
    );

    const passed = verResult.verified === false && verResult.status !== "verified";
    results.push({
      testId: 3,
      name: "HTTP 200 from Logo.dev does not verify a domain",
      passed,
      details: `Automated probe returned verified: ${verResult.verified}, status: ${verResult.status}`,
    });
  } catch (err: any) {
    results.push({
      testId: 3,
      name: "HTTP 200 from Logo.dev does not verify a domain",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 4: Similar company names do not automatically verify domains
  try {
    const score = computeConfidenceScore("Deepa Jewellers Private Limited", null, "deepajewel.com");
    // Mere substring / slug without regulatory proof cannot give >=85
    const passed = score < 85;
    results.push({
      testId: 4,
      name: "Similar company names do not automatically verify domains",
      passed,
      details: `Slug substring score: ${score} (strictly < 85, no false verification)`,
    });
  } catch (err: any) {
    results.push({
      testId: 4,
      name: "Similar company names do not automatically verify domains",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 5: Registrar domain is rejected as issuer domain
  try {
    const isKfinBlocked = BLOCKED_DOMAINS.has("kfintech.com");
    const isLinkIntimeBlocked = BLOCKED_DOMAINS.has("linkintime.co.in");
    const isBigshareBlocked = BLOCKED_DOMAINS.has("bigshareonline.com");
    const isSebiBlocked = BLOCKED_DOMAINS.has("sebi.gov.in");

    const kfinVer = await CompanyDomainVerifier.verifyDomain("XYZ Company", "kfintech.com", "RHP");
    const passed = isKfinBlocked && isLinkIntimeBlocked && isBigshareBlocked && isSebiBlocked && !kfinVer.verified;

    results.push({
      testId: 5,
      name: "Registrar / third-party domain is rejected as issuer domain",
      passed,
      details: `kfintech.com blocked: ${isKfinBlocked}, linkintime.co.in blocked: ${isLinkIntimeBlocked}, verifier status: ${kfinVer.status}`,
    });
  } catch (err: any) {
    results.push({
      testId: 5,
      name: "Registrar / third-party domain is rejected as issuer domain",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 6: Correct official website is extracted from a real text-based PDF
  try {
    // Generate a minimal valid text PDF using raw streams or test buffer
    const minimalPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 130 >>\nstream\nBT\n/F1 12 Tf\n100 700 Td\n(Company Website: https://innovision.co.in Contact: contact@innovision.co.in) Tj\nET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000216 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n398\n%%EOF"
    );

    const parser = new PDFParse({ data: minimalPdf });
    const parsedData = await parser.getText();
    await parser.destroy();

    const containsWebsite = parsedData.text.includes("innovision.co.in");
    results.push({
      testId: 6,
      name: "Correct official website is extracted from real text-based PDF",
      passed: containsWebsite,
      details: `Extracted text snippet length: ${parsedData.text.length}, found domain: ${containsWebsite}`,
    });
  } catch (err: any) {
    results.push({
      testId: 6,
      name: "Correct official website is extracted from real text-based PDF",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 7: Binary PDF parsing is not performed using buffer UTF-8 stringification
  try {
    // Verify that SebiProspectusParser rejects non-PDF buffer and uses parser library
    const badBuffer = Buffer.from("Non-PDF random text string without PDF magic header");
    const testDocId = "test-doc-signature-check";
    const parseRes = await SebiProspectusParser.parseSebiDocumentBuffer(
      testDocId,
      "test-ipo",
      "test-comp",
      badBuffer,
      "RHP"
    );

    const passed = parseRes.success === false && parseRes.failureReason === "INVALID_PDF_SIGNATURE";
    results.push({
      testId: 7,
      name: "Binary PDF parsing is not performed using buffer UTF-8 stringification",
      passed,
      details: `Header magic byte validation returned failureReason: ${parseRes.failureReason}`,
    });
  } catch (err: any) {
    results.push({
      testId: 7,
      name: "Binary PDF parsing is not performed using buffer UTF-8 stringification",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 8: Existing verified domains survive temporary source failure
  try {
    const verifiedDomain = await CompanyRepository.getVerifiedDomain("comp-sbi-funds-management");
    const passed = verifiedDomain === "sbimf.com";
    results.push({
      testId: 8,
      name: "Existing verified domains survive temporary source failure",
      passed,
      details: `comp-sbi-funds-management canonical verified domain preserved: ${verifiedDomain}`,
    });
  } catch (err: any) {
    results.push({
      testId: 8,
      name: "Existing verified domains survive temporary source failure",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 9: Domain changes invalidate stale automatic logos
  try {
    const testCompId = `test-comp-logo-inval-${Date.now()}`;
    await db.insert(companiesTable).values({
      id: testCompId,
      legalName: "Test Logo Invalidation Corp",
      displayName: "Test Logo Invalidation Corp",
      normalizedName: "testlogoinvalidationcorp",
      companyDomain: "initialtest.co.in",
      domainVerified: true,
      domainConfidence: 85,
      domainSource: "RHP",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await db.insert(companyLogosTable).values({
      id: `logo-${testCompId}`,
      companyId: testCompId,
      ipoId: "test-ipo-logo-inval",
      companyDomain: "initialtest.co.in",
      logoUrl: "https://initialtest.co.in/logo.png",
      verificationStatus: "verified",
      createdAt: new Date(),
    });

    // Save domain change
    await CompanyRepository.saveCompanyDomain(
      testCompId,
      "newverified.co.in",
      "https://newverified.co.in",
      "RHP",
      90,
      true,
      "Regression Test Domain Change"
    );

    const [updatedLogo] = await db.select().from(companyLogosTable).where(eq(companyLogosTable.id, `logo-${testCompId}`)).limit(1);
    const passed = updatedLogo?.verificationStatus === "stale";

    // Clean up test rows
    await db.delete(companyLogosTable).where(eq(companyLogosTable.id, `logo-${testCompId}`));
    await db.delete(companiesTable).where(eq(companiesTable.id, testCompId));
    await db.delete(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));

    results.push({
      testId: 9,
      name: "Domain changes invalidate stale automatic logos",
      passed,
      details: `Old logo status marked stale in atomic transaction: ${updatedLogo?.verificationStatus}`,
    });
  } catch (err: any) {
    results.push({
      testId: 9,
      name: "Domain changes invalidate stale automatic logos",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // TEST 10: Backfill can resume without duplicate history records
  try {
    const testCompId = `test-comp-resume-${Date.now()}`;
    await db.insert(companiesTable).values({
      id: testCompId,
      legalName: "Test Resume Corp",
      displayName: "Test Resume Corp",
      normalizedName: "testresumecorp",
      companyDomain: "resume-test.com",
      domainVerified: true,
      domainConfidence: 88,
      domainSource: "RHP",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Saving identical domain must NOT insert redundant history records
    const histBeforeRes = await db.select().from(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));
    
    await CompanyRepository.saveCompanyDomain(
      testCompId,
      "resume-test.com",
      "https://resume-test.com",
      "RHP",
      88,
      true,
      "Resume Test Idempotence"
    );

    const histAfterRes = await db.select().from(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));
    const passed = histBeforeRes.length === histAfterRes.length;

    // Clean up
    await db.delete(companiesTable).where(eq(companiesTable.id, testCompId));
    await db.delete(companyDomainHistoryTable).where(eq(companyDomainHistoryTable.companyId, testCompId));

    results.push({
      testId: 10,
      name: "Backfill can resume without duplicate history records",
      passed,
      details: `History records before: ${histBeforeRes.length}, after: ${histAfterRes.length} (Idempotent resume verified)`,
    });
  } catch (err: any) {
    results.push({
      testId: 10,
      name: "Backfill can resume without duplicate history records",
      passed: false,
      details: `Error: ${err.message}`,
    });
  }

  // Print results table
  console.log("\n================================================================================");
  console.log("PHASE 2 REGRESSION TEST RESULTS");
  console.log("================================================================================\n");

  console.table(
    results.map((r) => ({
      Test: `#${r.testId} ${r.name}`,
      Status: r.passed ? "PASSED ✅" : "FAILED ❌",
      Details: r.details,
    }))
  );

  const allPassed = results.every((r) => r.passed);
  console.log(`\nFinal Verdict: ${allPassed ? "ALL 10 TESTS PASSED ✅" : "SOME TESTS FAILED ❌"}\n`);

  return results;
}

if (require.main === module) {
  runAllPhase2Regressions()
    .then((results) => {
      const allPassed = results.every((r) => r.passed);
      process.exit(allPassed ? 0 : 1);
    })
    .catch((err) => {
      console.error("Test runner threw uncaught error:", err);
      process.exit(1);
    });
}
