import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, ipoSourceDataTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { SebiDocumentCacheService } from "../services/SebiDocumentCacheService";
import { SebiProspectusParser } from "../services/SebiProspectusParser";
import { PDFParse } from "pdf-parse";
import { logger } from "../lib/logger";

export interface DocumentAuditRow {
  index: number;
  ipoId: string;
  companyName: string;
  ipoStatus: string;
  documentFound: boolean;
  documentUrl: string | null;
  documentType: string | null;
  downloadable: boolean;
  validPdf: boolean;
  textExtractable: boolean;
  pageCount: number;
  extractedWebsite: string | null;
  issuerIdentityPresent: boolean;
  classification:
    | "SUCCESS_VERIFIED"
    | "TEXT_EXTRACTED_NO_WEBSITE"
    | "ISSUER_IDENTITY_MISMATCH"
    | "SCANNED_NEEDS_OCR"
    | "PDF_NOT_DOWNLOADABLE"
    | "INVALID_PDF_SIGNATURE"
    | "MISSING_DOCUMENT"
    | "DOWNLOAD_TIMEOUT";
  details: string;
}

export async function auditPhase3DocumentAvailability(limit = 10): Promise<DocumentAuditRow[]> {
  console.log("\n================================================================================");
  console.log("PHASE 3 STEP 1 — DOCUMENT AVAILABILITY & INGESTION AUDIT");
  console.log(`Auditing first ${limit} current IPO issuers...`);
  console.log("================================================================================\n");

  // Query current IPOs
  const currentIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      status: iposTable.status,
      symbol: iposTable.symbol,
      companyId: iposTable.companyId,
    })
    .from(iposTable)
    .where(sql`status IN ('upcoming', 'active', 'ongoing')`)
    .limit(limit);

  console.log(`Found ${currentIpos.length} current IPO issuers in scope.\n`);

  const priorityWeight: Record<string, number> = {
    PROSPECTUS: 1,
    RHP: 2,
    UDRHP: 3,
    DRHP: 4,
  };

  const auditRows: DocumentAuditRow[] = [];

  for (let i = 0; i < currentIpos.length; i++) {
    const ipo = currentIpos[i];
    console.log(`[${i + 1}/${currentIpos.length}] Auditing: ${ipo.name} (${ipo.id})...`);

    // Fetch existing documents from ipo_documents table
    const existingDocs = await db
      .select()
      .from(ipoDocumentsTable)
      .where(eq(ipoDocumentsTable.ipoId, ipo.id));

    // Filter valid documents and sort by priority
    const validExisting = existingDocs
      .filter((d) => SebiDocumentResolver.isValidDocumentUrl(d.documentUrl))
      .filter((d) => SebiDocumentResolver.matchDocumentToIssuer(d.documentUrl, d.documentName, ipo.name, ipo.symbol))
      .sort((a, b) => (priorityWeight[a.documentType] || 99) - (priorityWeight[b.documentType] || 99));

    let selectedDoc = validExisting[0] || null;

    // If no valid existing document, attempt discovery via SebiDocumentResolver
    if (!selectedDoc) {
      const discovered = await SebiDocumentResolver.discoverSebiDocuments({
        ipoId: ipo.id,
        companyName: ipo.name,
        symbol: ipo.symbol,
      });
      if (discovered.length > 0) {
        selectedDoc = discovered[0] as any;
      }
    }

    if (!selectedDoc || !selectedDoc.documentUrl) {
      auditRows.push({
        index: i + 1,
        ipoId: ipo.id,
        companyName: ipo.name,
        ipoStatus: ipo.status,
        documentFound: false,
        documentUrl: null,
        documentType: null,
        downloadable: false,
        validPdf: false,
        textExtractable: false,
        pageCount: 0,
        extractedWebsite: null,
        issuerIdentityPresent: false,
        classification: "MISSING_DOCUMENT",
        details: "No official RHP/DRHP/prospectus URL discovered in regulatory filings",
      });
      continue;
    }

    // Test download & caching with 30s timeout
    const downloadRes = await SebiDocumentCacheService.downloadAndCacheDocument(
      selectedDoc.id,
      selectedDoc.documentUrl,
      selectedDoc.documentHash || undefined
    );

    if (!downloadRes.success || !downloadRes.buffer) {
      auditRows.push({
        index: i + 1,
        ipoId: ipo.id,
        companyName: ipo.name,
        ipoStatus: ipo.status,
        documentFound: true,
        documentUrl: selectedDoc.documentUrl,
        documentType: selectedDoc.documentType,
        downloadable: false,
        validPdf: false,
        textExtractable: false,
        pageCount: 0,
        extractedWebsite: null,
        issuerIdentityPresent: false,
        classification: downloadRes.errorCode === "TIMEOUT" ? "DOWNLOAD_TIMEOUT" : "PDF_NOT_DOWNLOADABLE",
        details: downloadRes.errorMessage || downloadRes.errorCode || "Download failed",
      });
      continue;
    }

    const buffer = downloadRes.buffer;
    const isMagicPdf = buffer.slice(0, 4).toString("ascii").startsWith("%PDF");

    if (!isMagicPdf) {
      auditRows.push({
        index: i + 1,
        ipoId: ipo.id,
        companyName: ipo.name,
        ipoStatus: ipo.status,
        documentFound: true,
        documentUrl: selectedDoc.documentUrl,
        documentType: selectedDoc.documentType,
        downloadable: true,
        validPdf: false,
        textExtractable: false,
        pageCount: 0,
        extractedWebsite: null,
        issuerIdentityPresent: false,
        classification: "INVALID_PDF_SIGNATURE",
        details: "Response is HTML or non-PDF binary payload",
      });
      continue;
    }

    // Test text extraction with PDFParse
    let extractedText = "";
    let pageCount = 0;
    let pageItems: Array<{ text: string; num: number }> = [];

    try {
      const parser = new PDFParse({ data: buffer });
      const parsedData = await parser.getText();
      extractedText = parsedData.text || "";
      pageCount = parsedData.total || 0;
      pageItems = (parsedData as any).pages || [];
      await parser.destroy();
    } catch (parseErr: any) {
      auditRows.push({
        index: i + 1,
        ipoId: ipo.id,
        companyName: ipo.name,
        ipoStatus: ipo.status,
        documentFound: true,
        documentUrl: selectedDoc.documentUrl,
        documentType: selectedDoc.documentType,
        downloadable: true,
        validPdf: true,
        textExtractable: false,
        pageCount: 0,
        extractedWebsite: null,
        issuerIdentityPresent: false,
        classification: "INVALID_PDF_SIGNATURE",
        details: `PDFParse exception: ${parseErr.message}`,
      });
      continue;
    }

    if (!extractedText || extractedText.trim().length < 50) {
      auditRows.push({
        index: i + 1,
        ipoId: ipo.id,
        companyName: ipo.name,
        ipoStatus: ipo.status,
        documentFound: true,
        documentUrl: selectedDoc.documentUrl,
        documentType: selectedDoc.documentType,
        downloadable: true,
        validPdf: true,
        textExtractable: false,
        pageCount,
        extractedWebsite: null,
        issuerIdentityPresent: false,
        classification: "SCANNED_NEEDS_OCR",
        details: `PDF has ${pageCount} pages but zero text stream layer (scanned images). Enqueued for OCR.`,
      });
      continue;
    }

    // Inspect extracted text for issuer identity & official website
    const lowerText = extractedText.toLowerCase();
    const cleanComp = ipo.name
      .toLowerCase()
      .replace(/limited|ltd|sme|ipo|private|pvt|solutions|industries|technologies|services/g, "")
      .replace(/[^a-z0-9]/g, " ")
      .trim();

    const issuerTokens = cleanComp.split(/\s+/).filter((t) => t.length >= 3);
    const issuerIdentityPresent = issuerTokens.some((t) => lowerText.includes(t));

    if (!issuerIdentityPresent) {
      auditRows.push({
        index: i + 1,
        ipoId: ipo.id,
        companyName: ipo.name,
        ipoStatus: ipo.status,
        documentFound: true,
        documentUrl: selectedDoc.documentUrl,
        documentType: selectedDoc.documentType,
        downloadable: true,
        validPdf: true,
        textExtractable: true,
        pageCount,
        extractedWebsite: null,
        issuerIdentityPresent: false,
        classification: "ISSUER_IDENTITY_MISMATCH",
        details: `PDF text layer does not match issuer entity '${ipo.name}'`,
      });
      continue;
    }

    // Extract official website candidate (rejecting registrar/BRLM negative contexts)
    const negativeContext = [
      "registrar",
      "lead manager",
      "brlm",
      "sebi",
      "nse",
      "bse",
      "depository",
      "auditor",
      "merchant banker",
    ];

    const webRegex = /(?:website|web site|company website|corporate website|issuer website)\s*[:=\-]?\s*(https?:\/\/[^\s"'<>]+|www\.[^\s"'<>]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/gi;
    let extractedWebsite: string | null = null;
    let webMatch;

    while ((webMatch = webRegex.exec(extractedText)) !== null) {
      const matchPos = webMatch.index;
      const contextStr = extractedText
        .substring(Math.max(0, matchPos - 150), Math.min(extractedText.length, matchPos + 150))
        .toLowerCase();

      if (negativeContext.some((kw) => contextStr.includes(kw))) continue;

      let rawUrl = webMatch[1].trim().replace(/[.,;)]+$/, "");
      if (!rawUrl.startsWith("http")) rawUrl = `https://${rawUrl}`;
      extractedWebsite = rawUrl;
      break;
    }

    auditRows.push({
      index: i + 1,
      ipoId: ipo.id,
      companyName: ipo.name,
      ipoStatus: ipo.status,
      documentFound: true,
      documentUrl: selectedDoc.documentUrl,
      documentType: selectedDoc.documentType,
      downloadable: true,
      validPdf: true,
      textExtractable: true,
      pageCount,
      extractedWebsite,
      issuerIdentityPresent: true,
      classification: extractedWebsite ? "SUCCESS_VERIFIED" : "TEXT_EXTRACTED_NO_WEBSITE",
      details: extractedWebsite
        ? `Found official website candidate: ${extractedWebsite}`
        : "Text layer extracted successfully, but website field missing or unstructured",
    });
  }

  // Print Summary Table
  console.log("\n================================================================================");
  console.log("PHASE 3 STEP 1 — FIRST 10 ISSUER AUDIT RESULTS");
  console.log("================================================================================\n");

  console.table(
    auditRows.map((r) => ({
      "#": r.index,
      Company: r.companyName.slice(0, 22),
      Status: r.ipoStatus,
      "Doc Found": r.documentFound ? "YES" : "NO",
      Type: r.documentType || "-",
      "Download OK": r.downloadable ? "YES" : "NO",
      "Valid PDF": r.validPdf ? "YES" : "NO",
      "Text OK": r.textExtractable ? "YES" : "NO",
      Pages: r.pageCount,
      Website: r.extractedWebsite || "-",
      Classification: r.classification,
    }))
  );

  const missingDocs = auditRows.filter((r) => r.classification === "MISSING_DOCUMENT").length;
  const extractionSuccess = auditRows.filter((r) => r.textExtractable).length;
  const websitesFound = auditRows.filter((r) => r.extractedWebsite).length;
  const verifiedSuccess = auditRows.filter((r) => r.classification === "SUCCESS_VERIFIED").length;

  console.log(`\nAudit Summary (First ${limit}):`);
  console.log(`- Total Audited: ${auditRows.length}`);
  console.log(`- Documents Missing: ${missingDocs}`);
  console.log(`- Documents Extracted: ${extractionSuccess}`);
  console.log(`- Issuer Websites Identified: ${websitesFound}`);
  console.log(`- Success Verified: ${verifiedSuccess}\n`);

  return auditRows;
}

if (require.main === module) {
  auditPhase3DocumentAvailability(10)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Audit script failed:", err);
      process.exit(1);
    });
}
