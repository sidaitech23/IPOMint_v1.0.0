import "../loadEnv";
import assert from "assert";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { SebiProspectusParser, normalizeSplitUrls } from "../services/SebiProspectusParser";
import { CompanyDomainResolver } from "../services/CompanyDomainResolver";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { LogoResolver } from "../services/logo/LogoResolver";
import { LogoDevProvider } from "../services/logo/LogoDevProvider";
import { BrandfetchProvider } from "../services/logo/BrandfetchProvider";
import { OfficialWebsiteLogoProvider } from "../services/logo/OfficialWebsiteLogoProvider";
import { getCompanyInitials } from "../services/logo/domainUtils";
import { mapRowToIpo } from "../routes/ipos";
import { withJobLock } from "../lib/jobLock";

// ─── 1. Intermediary Exclusions Test ──────────────────────────────────────────
async function testIntermediaryExclusions() {
  console.log("CHECK 1: Issuer website selected when PDF contains intermediary domains...");

  const mockPdfText = `
    GENERAL INFORMATION - SECTION II
    REGISTERED AND CORPORATE OFFICE OF THE ISSUER:
    Amagi Media Labs Limited
    Outer Ring Road, Kadubeesanahalli, Bengaluru 560103, Karnataka, India
    Contact Person: Ms. Compliance Officer
    Telephone: +91 80 1234 5678
    Email: cs@amagi.com
    Website: www.amagi.com

    BOOK RUNNING LEAD MANAGERS:
    Kotak Mahindra Capital Company Limited
    Website: www.kotak.com
    Email: amagi.ipo@kotak.com

    ICICI Securities Limited
    Website: www.icicisecurities.com

    REGISTRAR TO THE OFFER:
    Link Intime India Private Limited
    Website: www.linkintime.co.in
    Email: amagi.ipo@linkintime.co.in

    STATUTORY AUDITORS TO THE COMPANY:
    Price Waterhouse Chartered Accountants LLP
    Website: www.pwc.in
  `;

  const { candidates } = SebiProspectusParser.extractCandidatesWithPages(
    [{ text: mockPdfText, num: 4 }],
    mockPdfText
  );

  console.log("  Extracted Candidates:", candidates.map((c) => ({ domain: c.domain, section: c.section, page: c.page })));

  // Intermediary domains (kotak.com, icicisecurities.com, linkintime.co.in, pwc.in) must be excluded!
  assert(
    !candidates.some((c) => c.domain === "kotak.com"),
    "Kotak (BRLM) must be excluded from candidates"
  );
  assert(
    !candidates.some((c) => c.domain === "linkintime.co.in"),
    "Link Intime (Registrar) must be excluded from candidates"
  );
  assert(
    !candidates.some((c) => c.domain === "pwc.in"),
    "PwC (Auditor) must be excluded from candidates"
  );

  // Issuer website www.amagi.com MUST be extracted and selected
  const amagiCand = candidates.find((c) => c.domain === "amagi.com");
  assert(amagiCand != null, "amagi.com must be extracted as the valid issuer website candidate");
  assert.equal(amagiCand.section, "REGISTERED_AND_CORPORATE_OFFICE");
  assert.equal(amagiCand.page, 4);

  console.log("  ✓ Intermediary domains strictly rejected; canonical issuer domain correctly selected.\n");
}

// ─── 2. Incorrect Issuer Document Rejected ────────────────────────────────────
function testIncorrectDocumentRejected() {
  console.log("CHECK 2: Incorrect issuer document rejected (strict identity matching)...");

  const companyName = "Amagi Media Labs Limited";
  const symbol = "AMAGI";
  const cin = "U72900KA2008PLC045479";

  // Case A: Correct document with legal name tokens & CIN
  const correctMatch = SebiDocumentResolver.matchDocumentToIssuer(
    "https://www.bseindia.com/downloads/UploadDocs/Amagi_Media_Labs_RHP.pdf",
    "Amagi Media Labs RHP",
    companyName,
    symbol,
    cin
  );
  assert.equal(correctMatch, true, "Valid issuer RHP must match");

  // Case B: Completely different company filing that shares a generic token like 'media'
  const unrelatedMediaFiling = SebiDocumentResolver.matchDocumentToIssuer(
    "https://www.bseindia.com/downloads/UploadDocs/Zee_Media_Corporation_RHP.pdf",
    "Zee Media Corporation Limited Prospectus",
    companyName,
    symbol,
    cin
  );
  assert.equal(unrelatedMediaFiling, false, "Loose substring overlap ('media') must NOT match unrelated company document");

  // Case C: Mismatched company name with no symbol/CIN match
  const completelyWrongFiling = SebiDocumentResolver.matchDocumentToIssuer(
    "https://www.bseindia.com/downloads/UploadDocs/Tata_Power_RHP.pdf",
    "Tata Power Limited RHP",
    companyName,
    symbol,
    cin
  );
  assert.equal(completelyWrongFiling, false, "Unrelated filing must be rejected");

  console.log("  ✓ Strict document matching confirmed: loose substrings rejected.\n");
}

// ─── 3. Split-Line Website Extraction ─────────────────────────────────────────
function testSplitLineWebsiteExtraction() {
  console.log("CHECK 3: Split-line website extraction...");

  // Sample 1: Line break after www.
  const sample1 = "Company Website: www.\nshadowfax.in\nTelephone: 080 123456";
  const norm1 = normalizeSplitUrls(sample1);
  assert(norm1.includes("www.shadowfax.in"), "Line break after www. must be joined");

  // Sample 2: Line break before TLD
  const sample2 = "Website of our Company: https://www.bharatcokingcoal.\nin";
  const norm2 = normalizeSplitUrls(sample2);
  assert(norm2.includes("bharatcokingcoal.in"), "Line break before TLD must be joined");

  // Sample 3: Line break after https://
  const sample3 = "Corporate Website: https://\namagi.com/investor";
  const norm3 = normalizeSplitUrls(sample3);
  assert(norm3.includes("https://amagi.com"), "Line break after protocol must be joined");

  const { candidates } = SebiProspectusParser.extractCandidatesWithPages(
    [{ text: sample1, num: 1 }, { text: sample2, num: 2 }],
    `${sample1}\n${sample2}`
  );

  assert(candidates.some((c) => c.domain === "shadowfax.in"), "shadowfax.in must be extracted from split text");
  assert(candidates.some((c) => c.domain === "bharatcokingcoal.in"), "bharatcokingcoal.in must be extracted from split text");

  console.log("  ✓ Split-line URLs accurately joined and normalized.\n");
}

// ─── 4. Scanned/Empty PDF Unresolved State ─────────────────────────────────────
async function testScannedPdfHandling() {
  console.log("CHECK 4: Scanned/empty PDF produces explicit unresolved state...");

  // Buffer with valid %PDF magic header but empty stream/text
  const emptyPdfBuffer = Buffer.from("%PDF-1.7\n%EOF\n" + " ".repeat(100));

  const result = await SebiProspectusParser.parseSebiDocumentBuffer(
    "test_doc_scanned_1",
    "test_ipo_1",
    "test_comp_1",
    emptyPdfBuffer,
    "RHP"
  );

  assert.equal(result.success, false, "Scanned/empty PDF must fail gracefully");
  assert(
    result.failureReason === "SCANNED_PDF_NO_TEXT" || result.failureReason === "PDF_TEXT_EMPTY" || result.failureReason === "PDF_PARSE_EXCEPTION",
    `Failure reason must be explicit unresolved state (got: ${result.failureReason})`
  );
  assert.equal(result.extractedDomain, null, "Must NOT guess a domain from empty text");

  console.log(`  ✓ Scanned/empty PDF cleanly mapped to explicit unresolved state: ${result.failureReason}.\n`);
}

// ─── 5. Manual Verified Domain Preserved ──────────────────────────────────────
async function testManualVerifiedDomainPreserved() {
  console.log("CHECK 5: Manual verified domain preserved (manual lock override)...");

  // Simulate context where manual domain is locked
  const outcome = await CompanyDomainResolver.resolveDomain({
    id: "comp_manual_test",
    legalName: "Test Company Limited",
    displayName: "Test Company",
    manualDomainLocked: true,
    manualCompanyDomain: "locked-official-site.com",
    manualOfficialWebsite: "https://locked-official-site.com",
    existingCompanyDomain: "locked-official-site.com",
    rhpWebsite: "https://automated-candidate.com", // Discovered candidate must NOT overwrite
  });

  assert.equal(outcome.canonicalDomain, "locked-official-site.com", "Manual locked domain must take priority");
  assert.equal(outcome.domainVerified, true);
  assert.equal(outcome.domainConfidence, 100);
  assert.equal(outcome.verificationMethod, "MANUAL_ADMIN_LOCK");

  console.log("  ✓ Manual verified domain strictly preserved; automated overwrite blocked.\n");
}

// ─── 6. Domain Survives Logo Provider Failure ─────────────────────────────────
async function testDomainSurvivesLogoFailure() {
  console.log("CHECK 6: Verified domain surviving a logo-provider failure...");

  // Mock an IPO with verified domain where logo providers return nothing
  const mockIpo = {
    id: "test-ipo-no-logo",
    name: "Valid Verified Enterprise Limited",
    companyId: "comp-valid-verified",
    companyDomain: "valid-verified-enterprise.in",
    domainVerified: true,
    domainConfidence: 90,
  };

  // Temporarily stub candidate providers to simulate provider failure / no image returned
  const origLd = LogoDevProvider.prototype.getLogo;
  const origBf = BrandfetchProvider.prototype.getLogo;
  const origWeb = OfficialWebsiteLogoProvider.prototype.getLogo;

  LogoDevProvider.prototype.getLogo = async () => null;
  BrandfetchProvider.prototype.getLogo = async () => null;
  OfficialWebsiteLogoProvider.prototype.getLogo = async () => null;

  try {
    const logoResult = await LogoResolver.resolveCompanyLogoAsync(mockIpo, {
      dryRun: true,
    });

    // Logo providers had no image -> url must be null, provider must be initials
    assert.equal(logoResult.url, null, "When logo providers have no image, url must be null");
    assert.equal(logoResult.provider, "initials");
    assert.equal(logoResult.fallback, "VV", "Fallback must return 2-letter initials");

    // Domain verification remains intact
    assert.equal(mockIpo.domainVerified, true, "Domain verification must remain untouched on logo provider failure");
    assert.equal(mockIpo.companyDomain, "valid-verified-enterprise.in", "Verified domain must be preserved");

    console.log("  ✓ Domain verification strictly preserved; logo provider failure falls back to initials.\n");
  } finally {
    LogoDevProvider.prototype.getLogo = origLd;
    BrandfetchProvider.prototype.getLogo = origBf;
    OfficialWebsiteLogoProvider.prototype.getLogo = origWeb;
  }
}

// ─── 7. Repeated Processing & Duplicate Records Guard ─────────────────────────
async function testRepeatedProcessingGuard() {
  console.log("CHECK 7: Repeated processing avoiding duplicate records (advisory lock)...");

  const lockKey = `rhp_process_${Date.now()}`;
  let lockAHeld = false;
  let releaseA: () => void;
  const holdPromise = new Promise<void>((r) => { releaseA = r; });

  const runA = withJobLock(lockKey, async () => {
    lockAHeld = true;
    await holdPromise;
    return "JOB_A_DONE";
  }, 10000);

  // Wait until Lock A is acquired
  while (!lockAHeld) {
    await new Promise((r) => setTimeout(r, 20));
  }

  // Attempt duplicate processing under same lock
  const runB = await withJobLock(lockKey, async () => {
    return "SHOULD_NOT_EXECUTE";
  }, 5000);

  assert.equal(runB.ran, false, "Concurrent duplicate run must be rejected");
  assert.equal(runB.skippedReason, "ACTIVE_LOCK_HELD");

  releaseA!();
  const resA = await runA;
  assert.equal(resA.ran, true);
  assert.equal(resA.result, "JOB_A_DONE");

  console.log("  ✓ Duplicate-run protection confirmed; parallel jobs safely rejected.\n");
}

// ─── 8. Saved Logo Appears in API Response ────────────────────────────────────
function testSavedLogoInApiResponse() {
  console.log("CHECK 8: Saved logo appearing in the API response...");

  const mockDbRow: any = {
    id: "bharat-coking-coal",
    name: "Bharat Coking Coal Limited",
    symbol: "BHARATCOAL",
    type: "Mainboard",
    exchange: "NSE",
    priceBand: "₹25 - ₹28",
    lotSize: 500,
    issueSize: "₹1,200 Cr",
    openDate: "09 Jan 2026",
    closeDate: "13 Jan 2026",
    allotmentDate: "14 Jan 2026",
    listingDate: "TBA",
    status: "closed",
    companyId: "comp-bharat-coking-coal",
    companyLegalName: "Bharat Coking Coal Limited",
    companyBrandName: "BCCL",
    canonicalCompanyDomain: "bcclweb.in",
    domainVerified: true,
    domainConfidence: 100,
    domainSource: "REGULATORY_EXCHANGE_FILING",
    companyLogoUrl: "/api/logo/files/comp-bharat-coking-coal_2fe7484bc5.png",
    companyLogoSource: "logo_dev",
    companyLogoVerified: true,
    companyLogoConfidence: 94,
    storedGmp: 12,
    storedGmpPercent: 42.8,
  };

  const ipoResponse = mapRowToIpo(mockDbRow, null);

  assert.equal(
    ipoResponse.logoUrl,
    "/api/logo/files/comp-bharat-coking-coal_2fe7484bc5.png",
    "API response must return exact versioned stored logo URL"
  );
  assert.equal(ipoResponse.company.domain, "bcclweb.in");
  assert.equal(ipoResponse.company.domainVerified, true);
  assert.equal(ipoResponse.logo.verified, true);
  assert.equal(ipoResponse.logo.fallback, "BC");

  console.log("  ✓ API IPO response correctly maps stored logo and verified company metadata.\n");
}

// ─── Master Runner ────────────────────────────────────────────────────────────
async function runAllChecks() {
  console.log("==========================================================================");
  console.log("IPO-MINT RHP → DOMAIN → LOGO WORKFLOW VERIFICATION SUITE");
  console.log("==========================================================================\n");

  await testIntermediaryExclusions();
  testIncorrectDocumentRejected();
  testSplitLineWebsiteExtraction();
  await testScannedPdfHandling();
  await testManualVerifiedDomainPreserved();
  await testDomainSurvivesLogoFailure();
  await testRepeatedProcessingGuard();
  testSavedLogoInApiResponse();

  console.log("==========================================================================");
  console.log("ALL 8 WORKFLOW VERIFICATION CHECKS PASSED SUCCESSFULLY!");
  console.log("==========================================================================");
}

runAllChecks().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
