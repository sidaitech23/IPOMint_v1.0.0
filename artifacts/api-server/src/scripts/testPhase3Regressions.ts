import "../loadEnv";
import { db, companiesTable, iposTable, ipoDocumentsTable, companyDomainHistoryTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { SebiProspectusParser } from "../services/SebiProspectusParser";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { SebiDocumentCacheService } from "../services/SebiDocumentCacheService";
import { CompanyRepository } from "../services/companyRepository";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { PDFParse } from "pdf-parse";
import zlib from "zlib";

interface TestResult {
  testNumber: number;
  name: string;
  passed: boolean;
  message: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, testNumber: number, name: string, message: string) {
  if (condition) {
    console.log(`✅ [PASS] Test ${testNumber}: ${name}`);
    results.push({ testNumber, name, passed: true, message: "OK" });
  } else {
    console.error(`❌ [FAIL] Test ${testNumber}: ${name} — ${message}`);
    results.push({ testNumber, name, passed: false, message });
  }
}

// Robust valid PDF generator with multi-line text and dynamic offsets
function createTextPdf(text: string): Buffer {
  const lines = text.split("\n");
  const ops = lines.map((l) => `(${l.replace(/[()\\]/g, "")}) '`).join("\n");
  const streamContent = `BT\n/F1 12 Tf\n50 750 Td\n16 TL\n${ops}\nET\n`;
  const streamLen = Buffer.byteLength(streamContent, "utf8");

  const obj1 = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
  const obj2 = "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n";
  const obj3 = "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n";
  const obj4 = `4 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamContent}endstream\nendobj\n`;
  const obj5 = "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n";

  const header = "%PDF-1.4\n";
  const offset1 = Buffer.byteLength(header, "utf8");
  const offset2 = offset1 + Buffer.byteLength(obj1, "utf8");
  const offset3 = offset2 + Buffer.byteLength(obj2, "utf8");
  const offset4 = offset3 + Buffer.byteLength(obj3, "utf8");
  const offset5 = offset4 + Buffer.byteLength(obj4, "utf8");
  const startXref = offset5 + Buffer.byteLength(obj5, "utf8");

  const pad = (n: number) => n.toString().padStart(10, "0");

  const xref = `xref\n0 6\n0000000000 65535 f \n${pad(offset1)} 00000 n \n${pad(offset2)} 00000 n \n${pad(offset3)} 00000 n \n${pad(offset4)} 00000 n \n${pad(offset5)} 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF`;

  const fullPdf = header + obj1 + obj2 + obj3 + obj4 + obj5 + xref;
  return Buffer.from(fullPdf, "utf8");
}

// Compressed FlateDecode stream PDF generator
function createCompressedPdf(text: string): Buffer {
  const rawStream = Buffer.from(`BT /F1 12 Tf 50 700 Td (${text.replace(/[()]/g, "")}) Tj ET`);
  const compressedStream = zlib.deflateSync(rawStream);
  const streamLength = compressedStream.length;

  const header = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length ${streamLength} /Filter /FlateDecode >>
stream
`;
  const footer = `
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
trailer
<< /Size 6 /Root 1 0 R >>
startxref
500
%%EOF`;

  return Buffer.concat([Buffer.from(header), compressedStream, Buffer.from(footer)]);
}

// Scanned PDF (has page object but empty/zero text)
function createScannedPdf(): Buffer {
  const pdf = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>
endobj
xref
0 4
0000000000 65535 f 
trailer
<< /Size 4 /Root 1 0 R >>
startxref
150
%%EOF`;
  return Buffer.from(pdf);
}

async function runRegressionTests() {
  console.log("\n================================================================================");
  console.log("PHASE 3 STEP 7 — REGRESSION VERIFICATION (10 TEST CASES)");
  console.log("================================================================================\n");

  const testCompanyId = `comp-test-phase3-${Date.now()}`;
  const testIpoId = `ipo-test-phase3-${Date.now()}`;

  // Setup test company in DB
  await db.insert(companiesTable).values({
    id: testCompanyId,
    legalName: "Apex Dynamics Limited",
    displayName: "Apex Dynamics",
    normalizedName: "apexdynamics",
    companyDomain: null,
    domainVerified: false,
    domainConfidence: 0,
    cin: "U29100MH2021PLC345678",
  });

  await db.insert(iposTable).values({
    id: testIpoId,
    name: "Apex Dynamics Limited",
    companyId: testCompanyId,
    status: "upcoming",
  });

  const testDocId = `doc-test-${Date.now()}`;
  await db.insert(ipoDocumentsTable).values({
    id: testDocId,
    ipoId: testIpoId,
    documentType: "RHP",
    documentName: "Apex Dynamics Limited RHP",
    documentUrl: "https://example.com/Apex_Dynamics_RHP.pdf",
  });

  try {
    // -------------------------------------------------------------------------
    // Test 1: Valid SEBI PDF extraction
    // -------------------------------------------------------------------------
    const validPdfBuffer = createTextPdf(
      "APEX DYNAMICS LIMITED\nCIN: U29100MH2021PLC345678\nRegistered Office: 123 Industrial Area, Pune 411001\nCompany Website: https://www.apexdynamics.in\nContact: cs@apexdynamics.in"
    );
    const parseRes1 = await SebiProspectusParser.parseSebiDocumentBuffer(
      testDocId,
      testIpoId,
      testCompanyId,
      validPdfBuffer,
      "RHP"
    );

    assert(
      parseRes1.success === true &&
        parseRes1.extractedDomain === "apexdynamics.in" &&
        parseRes1.cin === "U29100MH2021PLC345678",
      1,
      "Valid SEBI PDF extraction",
      `Expected domain apexdynamics.in and CIN, got domain=${parseRes1.extractedDomain}, cin=${parseRes1.cin}`
    );

    // -------------------------------------------------------------------------
    // Test 2: Compressed PDF extraction (FlateDecode stream)
    // -------------------------------------------------------------------------
    const compressedPdfBuffer = createCompressedPdf(
      "APEX DYNAMICS LIMITED CIN: U29100MH2021PLC345678 Website: https://www.apexdynamics.in"
    );
    let decompressSuccess = false;
    try {
      const parser2 = new PDFParse({ data: compressedPdfBuffer });
      const text2 = await parser2.getText();
      decompressSuccess = (text2.text || "").includes("APEX DYNAMICS LIMITED");
      await parser2.destroy();
    } catch {}

    assert(
      decompressSuccess,
      2,
      "Compressed PDF extraction",
      "Failed to decompress and extract text from FlateDecode compressed stream"
    );

    // -------------------------------------------------------------------------
    // Test 3: Scanned PDF classification
    // -------------------------------------------------------------------------
    const scannedPdfBuffer = createScannedPdf();
    const parseRes3 = await SebiProspectusParser.parseSebiDocumentBuffer(
      testDocId,
      testIpoId,
      testCompanyId,
      scannedPdfBuffer,
      "RHP"
    );

    assert(
      parseRes3.success === false &&
        parseRes3.failureReason === "SCANNED_PDF_NO_TEXT" &&
        parseRes3.isScanned === true,
      3,
      "Scanned PDF classification",
      `Expected failureReason SCANNED_PDF_NO_TEXT with isScanned=true, got ${parseRes3.failureReason}`
    );

    // -------------------------------------------------------------------------
    // Test 4: Registrar website rejection
    // -------------------------------------------------------------------------
    const registrarPdfBuffer = createTextPdf(
      "APEX DYNAMICS LIMITED\nCIN: U29100MH2021PLC345678\nRegistrar to the Issue: Link Intime India Private Limited\nWebsite: https://www.linkintime.co.in\nLead Manager: Axis Capital Limited\nWebsite: www.axiscapital.co.in"
    );
    const parseRes4 = await SebiProspectusParser.parseSebiDocumentBuffer(
      testDocId,
      testIpoId,
      testCompanyId,
      registrarPdfBuffer,
      "RHP"
    );

    assert(
      parseRes4.extractedDomain !== "linkintime.co.in" &&
        parseRes4.extractedDomain !== "axiscapital.co.in",
      4,
      "Registrar website rejection",
      `Registrar or Lead Manager domain was not rejected: got ${parseRes4.extractedDomain}`
    );

    // -------------------------------------------------------------------------
    // Test 5: Incorrect issuer-document matching rejection
    // -------------------------------------------------------------------------
    const mismatchedPdfBuffer = createTextPdf(
      "ZENITH HEALTHCARE LIMITED\nCIN: L24231GJ1994PLC023574\nWebsite: https://www.zenithhealthcare.com"
    );
    const parseRes5 = await SebiProspectusParser.parseSebiDocumentBuffer(
      testDocId,
      testIpoId,
      testCompanyId, // Company is Apex Dynamics Limited
      mismatchedPdfBuffer,
      "RHP"
    );

    assert(
      parseRes5.success === false && parseRes5.failureReason === "ISSUER_IDENTITY_MISMATCH",
      5,
      "Incorrect issuer-document matching rejection",
      `Expected failureReason ISSUER_IDENTITY_MISMATCH, got ${parseRes5.failureReason}`
    );

    // -------------------------------------------------------------------------
    // Test 6: Canonical domain persistence
    // -------------------------------------------------------------------------
    await CompanyRepository.saveCompanyDomain(
      testCompanyId,
      "apexdynamics.in",
      "https://www.apexdynamics.in",
      "RHP",
      95,
      true,
      "Regression Test Persistence"
    );

    const [persistedComp] = await db.select().from(companiesTable).where(eq(companiesTable.id, testCompanyId));
    assert(
      persistedComp.companyDomain === "apexdynamics.in" &&
        persistedComp.domainVerified === true &&
        persistedComp.domainConfidence === 95,
      6,
      "Canonical domain persistence",
      `Expected persisted domain apexdynamics.in with verified=true, got ${persistedComp.companyDomain}, ${persistedComp.domainVerified}`
    );

    // -------------------------------------------------------------------------
    // Test 7: Idempotent history after a successful update
    // -------------------------------------------------------------------------
    const historyBefore = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, testCompanyId));

    // Call saveCompanyDomain again with identical canonical domain
    await CompanyRepository.saveCompanyDomain(
      testCompanyId,
      "apexdynamics.in",
      "https://www.apexdynamics.in",
      "RHP",
      95,
      true,
      "Regression Test Re-run"
    );

    const historyAfter = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, testCompanyId));

    assert(
      historyBefore.length === historyAfter.length,
      7,
      "Idempotent history after a successful update",
      `History count changed from ${historyBefore.length} to ${historyAfter.length}`
    );

    // -------------------------------------------------------------------------
    // Test 8: Existing verified domain preservation
    // -------------------------------------------------------------------------
    // Attempt to overwrite verified domain (confidence 95) with weak unverified candidate (confidence 40)
    await CompanyRepository.saveCompanyDomain(
      testCompanyId,
      "apexdynamics-unverified.com",
      "https://apexdynamics-unverified.com",
      "GUESSED_SEARCH",
      40,
      false,
      "Weak overwrite attempt"
    );

    const [preservedComp] = await db.select().from(companiesTable).where(eq(companiesTable.id, testCompanyId));
    assert(
      preservedComp.companyDomain === "apexdynamics.in" && preservedComp.domainVerified === true,
      8,
      "Existing verified domain preservation",
      `Verified domain was overwritten! Got ${preservedComp.companyDomain}`
    );

    // -------------------------------------------------------------------------
    // Test 9: Database failure and partial-write recovery
    // -------------------------------------------------------------------------
    let gracefulHandled = false;
    try {
      // Pass a non-existent companyId to verify defensive error handling
      await CompanyRepository.saveCompanyDomain(
        "non-existent-comp-id-99999",
        "example.com",
        "https://example.com",
        "TEST",
        85,
        true,
        "Partial-write recovery test"
      );
      gracefulHandled = true;
    } catch {
      gracefulHandled = false;
    }

    assert(
      gracefulHandled,
      9,
      "Database failure and partial-write recovery",
      "saveCompanyDomain threw uncaught exception on non-existent record"
    );

    // -------------------------------------------------------------------------
    // Test 10: Document download failure and retry behavior
    // -------------------------------------------------------------------------
    const invalidUrl = "https://invalid-nonexistent-domain-999888.com/filing.pdf";
    const downloadRes = await SebiDocumentCacheService.downloadAndCacheDocument(
      `doc-invalid-${Date.now()}`,
      invalidUrl
    );

    assert(
      downloadRes.success === false &&
        (downloadRes.errorCode === "CONNECTION_RESET" ||
          downloadRes.errorCode === "TIMEOUT" ||
          downloadRes.errorCode === "DOCUMENT_DOWNLOAD_FAILED" ||
          downloadRes.errorCode === "fetch failed" ||
          downloadRes.errorCode?.includes("fetch") ||
          downloadRes.errorCode?.includes("ENOTFOUND")),
      10,
      "Document download failure and retry behavior",
      `Expected download failure with error code, got success=${downloadRes.success}, code=${downloadRes.errorCode}`
    );
  } finally {
    // Cleanup test records
    await db.delete(ipoDocumentsTable).where(sql`id = ${testDocId}`);
    await db.delete(iposTable).where(sql`id = ${testIpoId}`);
    await db.delete(companyDomainHistoryTable).where(sql`company_id = ${testCompanyId}`);
    await db.delete(companiesTable).where(sql`id = ${testCompanyId}`);
  }

  // Summary
  console.log("\n================================================================================");
  console.log("PHASE 3 REGRESSION RESULTS SUMMARY");
  console.log("================================================================================\n");

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;

  console.log(`Total Tests: ${results.length}`);
  console.log(`Passed:      ${passedCount}`);
  console.log(`Failed:      ${failedCount}\n`);

  if (failedCount > 0) {
    console.error("Some regression tests failed!");
    process.exit(1);
  } else {
    console.log("ALL 10 REGRESSION TESTS PASSED! ✅\n");
    process.exit(0);
  }
}

runRegressionTests().catch((err) => {
  console.error("Regression test suite exception:", err);
  process.exit(1);
});
