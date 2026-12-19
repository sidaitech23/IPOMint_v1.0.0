import "../loadEnv";
import {
  db,
  companiesTable,
  iposTable,
  ipoDocumentsTable,
  companyDomainHistoryTable,
  companyLogosTable,
} from "@workspace/db";
import { sql, eq, isNotNull, desc, and, or, inArray } from "drizzle-orm";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PDFParse } from "pdf-parse";

async function deepAudit() {
  console.log("================================================================================");
  console.log("PHASE 3.1: DEEP FORENSIC AUDIT OF EVIDENCE, PDFS, ATOMICITY & RECONCILIATION");
  console.log("================================================================================\n");

  const storageDir = path.resolve(__dirname, "../../storage/sebi_pdfs");

  // ===========================================================================
  // SECTION 1: AUDIT TECHNOCRAFT VENTURES PDF
  // ===========================================================================
  console.log("--- 1. TECHNOCRAFT VENTURES PDF FORENSIC ANALYSIS ---");
  const technocraftHash = "8e7e89a6142b693a2551e9b10662c65974e54ae14394561c90b51e96467220ff";
  const technocraftPdfPath = path.join(storageDir, `${technocraftHash}.pdf`);

  if (fs.existsSync(technocraftPdfPath)) {
    const fileBuf = fs.readFileSync(technocraftPdfPath);
    console.log(`Technocraft Cached PDF File: ${technocraftPdfPath}`);
    console.log(`File size: ${fileBuf.length} bytes`);

    try {
      const parser = new PDFParse({ data: fileBuf });
      const textResult = await parser.getText();
      const numPages = textResult.total;
      const fullText = textResult.text;
      await parser.destroy();

      console.log(`Total Pages: ${numPages}`);
      console.log(`Text Length: ${fullText.length} characters`);
      console.log("\n--- TECHNOCRAFT PDF FULL TEXT SNIPPET (First 1500 chars) ---");
      console.log(fullText.substring(0, 1500));
      console.log("--- END SNIPPET ---\n");

      // Check key phrases
      const isAnchorIntimation = /anchor\s+investor|anchor\s+allocation|intimation/i.test(fullText);
      const isRhp = /red\s+herring\s+prospectus/i.test(fullText);
      const isDrhp = /draft\s+red\s+herring/i.test(fullText);
      const containsWebsite = /https?:\/\/[^\s]+|www\.[^\s]+|technocraft/i.test(fullText);
      const containsCin = /[LUu][0-9]{5}[A-Za-z]{2}[0-9]{4}[A-Za-z]{3}[0-9]{6}/.test(fullText);

      console.log("Technocraft Document Analysis:");
      console.log(`- Mentions Anchor Investor / Intimation: ${isAnchorIntimation}`);
      console.log(`- Mentions Red Herring Prospectus:       ${isRhp}`);
      console.log(`- Mentions Draft Red Herring Prospectus: ${isDrhp}`);
      console.log(`- Mentions CIN:                          ${containsCin}`);
      console.log(`- Mentions Website/URL:                  ${containsWebsite}`);

      // Extract all URLs/domains in text
      const urlMatches = fullText.match(/(?:https?:\/\/|www\.)[^\s,;"')]+/gi) || [];
      console.log("- Extracted URLs in document:", urlMatches);
      const emailMatches = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi) || [];
      console.log("- Extracted Emails in document:", emailMatches);
    } catch (e: any) {
      console.error("Failed to parse Technocraft PDF:", e.message);
    }
  } else {
    console.warn("Technocraft PDF not found at:", technocraftPdfPath);
  }

  // ===========================================================================
  // SECTION 2: FORENSIC AUDIT OF ALL 13 CACHED PDFS IN STORAGE
  // ===========================================================================
  console.log("\n--- 2. FORENSIC AUDIT OF ALL 13 CACHED PDFS ---");
  const files = fs.readdirSync(storageDir).filter((f) => f.endsWith(".pdf"));
  console.log(`Found ${files.length} PDF files in cache.`);

  const pdfAuditResults = [];

  for (const f of files) {
    const fullPath = path.join(storageDir, f);
    const fileBuf = fs.readFileSync(fullPath);
    const hash = crypto.createHash("sha256").update(fileBuf).digest("hex");
    const stat = fs.statSync(fullPath);

    // Look up in ipo_documents table by document_hash or final_url
    const docsInDb = await db
      .select({
        id: ipoDocumentsTable.id,
        ipoId: ipoDocumentsTable.ipoId,
        documentType: ipoDocumentsTable.documentType,
        documentName: ipoDocumentsTable.documentName,
        documentUrl: ipoDocumentsTable.documentUrl,
        source: ipoDocumentsTable.source,
      })
      .from(ipoDocumentsTable)
      .where(
        or(
          eq(ipoDocumentsTable.documentHash, hash),
          sql`document_url LIKE ${`%${f.replace(".pdf", "")}%`}`
        )
      );

    let docType = docsInDb[0]?.documentType || "UNKNOWN";
    let docUrl = docsInDb[0]?.documentUrl || "UNTRACKED_IN_DB";
    let ipoId = docsInDb[0]?.ipoId || "UNKNOWN";

    let textExtractable = false;
    let pageCount = 0;
    let extractedLegalName = "UNKNOWN";
    let extractedCin: string | null = null;
    let extractedWebsites: string[] = [];

    try {
      const parser = new PDFParse({ data: fileBuf });
      const textRes = await parser.getText();
      pageCount = textRes.total;
      const text = textRes.text || "";
      await parser.destroy();

      if (text.trim().length > 100) {
        textExtractable = true;
        // Search CIN
        const cinMatch = text.match(/[LUu][0-9]{5}[A-Za-z]{2}[0-9]{4}[A-Za-z]{3}[0-9]{6}/);
        if (cinMatch) extractedCin = cinMatch[0];

        // Search URLs
        const urls = text.match(/(?:https?:\/\/|www\.)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi) || [];
        extractedWebsites = Array.from(new Set(urls.map((u) => u.toLowerCase())));

        // Legal name guess from first 500 chars
        const firstLines = text.substring(0, 500).split("\n").filter((l) => l.trim().length > 5);
        extractedLegalName = firstLines.slice(0, 3).join(" | ").replace(/\s+/g, " ");
      }
    } catch (err: any) {
      // Extraction failed
    }

    // Determine host category
    let hostCategory: "SEBI" | "EXCHANGE" | "ISSUER" | "THIRD_PARTY" = "THIRD_PARTY";
    if (docUrl.includes("sebi.gov.in")) hostCategory = "SEBI";
    else if (docUrl.includes("bseindia.com") || docUrl.includes("nseindia.com")) hostCategory = "EXCHANGE";
    else if (docUrl.includes("moneyview.in") || docUrl.includes("dhoottransmission.com") || docUrl.includes("esds.co.in")) hostCategory = "ISSUER";

    pdfAuditResults.push({
      fileName: f,
      sha256: hash,
      sizeBytes: stat.size,
      pageCount,
      textExtractable,
      dbDocType: docType,
      dbIpoId: ipoId,
      hostCategory,
      sourceUrl: docUrl,
      cin: extractedCin,
      sampleUrls: extractedWebsites.slice(0, 5),
    });
  }

  console.table(
    pdfAuditResults.map((r) => ({
      sha256: r.sha256.substring(0, 12) + "...",
      sizeMB: (r.sizeBytes / (1024 * 1024)).toFixed(2),
      pages: r.pageCount,
      extractable: r.textExtractable,
      type: r.dbDocType,
      host: r.hostCategory,
      ipo: r.dbIpoId,
      cin: r.cin || "N/A",
      urlHost: r.sourceUrl.substring(0, 40) + "...",
    }))
  );

  // ===========================================================================
  // SECTION 3: MONEYVIEW & ACME INDIA INDUSTRIES ORPHAN/ATTACHMENT INVESTIGATION
  // ===========================================================================
  console.log("\n--- 3. INVESTIGATION: MONEYVIEW & ACME INDIA INDUSTRIES LINKS ---");
  const moneyviewIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      companyDomain: iposTable.companyDomain,
    })
    .from(iposTable)
    .where(sql`name ILIKE '%moneyview%' OR id ILIKE '%moneyview%'`);
  console.log("IPOs matching moneyview:", moneyviewIpos);

  const acmeIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      companyDomain: iposTable.companyDomain,
    })
    .from(iposTable)
    .where(sql`name ILIKE '%acme%' OR id ILIKE '%acme%'`);
  console.log("IPOs matching acme:", acmeIpos);

  const technocraftIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      companyDomain: iposTable.companyDomain,
    })
    .from(iposTable)
    .where(sql`name ILIKE '%technocraft%' OR id ILIKE '%technocraft%'`);
  console.log("IPOs matching technocraft:", technocraftIpos);

  // ===========================================================================
  // SECTION 4: TEST ISOLATION & FIXTURE CONTAMINATION AUDIT
  // ===========================================================================
  console.log("\n--- 4. TEST FIXTURE CONTAMINATION IN PRODUCTION NEON DB ---");
  const fixtureComps = await db
    .select()
    .from(companiesTable)
    .where(
      or(
        sql`id LIKE 'test-%'`,
        sql`id LIKE 'comp-test%'`,
        sql`legal_name ILIKE '%test%'`,
        sql`legal_name ILIKE '%apex dynamics%'`
      )
    );
  console.log(`Found ${fixtureComps.length} test fixtures in companies table:`);
  console.table(
    fixtureComps.map((c) => ({
      id: c.id,
      legalName: c.legalName,
      domain: c.companyDomain,
      verified: c.domainVerified,
      confidence: c.domainConfidence,
      createdAt: c.createdAt,
    }))
  );

  const fixtureHistory = await db
    .select()
    .from(companyDomainHistoryTable)
    .where(
      or(
        sql`company_id LIKE 'test-%'`,
        sql`company_id LIKE 'non-existent%'`,
        sql`company_id LIKE 'comp-test%'`,
        sql`reason ILIKE '%test%'`
      )
    );
  console.log(`Found ${fixtureHistory.length} test fixtures in company_domain_history table:`);
  console.table(
    fixtureHistory.map((h) => ({
      id: h.id,
      companyId: h.companyId,
      newDomain: h.newDomain,
      confidence: h.confidence,
      reason: h.reason,
      changedAt: h.changedAt,
    }))
  );

  // ===========================================================================
  // SECTION 5: DATABASE ATOMICITY VERIFICATION
  // ===========================================================================
  console.log("\n--- 5. DATABASE ATOMICITY IN saveCompanyDomain ---");
  console.log(
    "Observation: Because drizzle neon-http driver sends separate HTTP POST requests, each query auto-commits immediately on Neon."
  );
  console.log(
    "Evidence: 'dom-hist-non-existent-comp-id-99999-...' rows were successfully committed to company_domain_history even though the company record did not exist!"
  );

  // ===========================================================================
  // SECTION 6: ORPHANED IPOS & DUPLICATE COMPANIES SUMMARY
  // ===========================================================================
  console.log("\n--- 6. ORPHANED IPOS ANALYSIS ---");
  const orphanedDetails = await db.execute(sql`
    SELECT i.id, i.name, i.company_id, i.company_domain
    FROM ipos i
    LEFT JOIN companies c ON i.company_id = c.id
    WHERE i.company_id IS NOT NULL AND c.id IS NULL
    LIMIT 10
  `);
  console.log("Sample Orphaned IPOs (pointing to non-existent company_id):");
  console.table((orphanedDetails as any).rows);

  console.log("\n================================================================================");
  console.log("DEEP AUDIT COMPLETE");
  console.log("================================================================================");
  process.exit(0);
}

deepAudit().catch((err) => {
  console.error("Deep audit failed:", err);
  process.exit(1);
});
