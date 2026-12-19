import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PDFParse } from "pdf-parse";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";

async function main() {
  console.log("==========================================================================");
  console.log("AUDITING SAVED RHP PDFS AND RECONCILING WITH CANONICAL IPOS");
  console.log("==========================================================================");

  const storageDir = path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs");
  const files = fs.readdirSync(storageDir).filter(f => f.endsWith(".pdf"));
  console.log(`Found ${files.length} saved PDF files in ${storageDir}\n`);

  // Load all IPOs and companies for matching
  const allIpos = await db.select({
    id: iposTable.id,
    name: iposTable.name,
    symbol: iposTable.symbol,
    companyId: iposTable.companyId,
  }).from(iposTable);

  const allCompanies = await db.select({
    id: companiesTable.id,
    legalName: companiesTable.legalName,
    displayName: companiesTable.displayName,
    symbol: companiesTable.symbol,
    cin: companiesTable.cin,
  }).from(companiesTable);

  const existingDocs = await db.select().from(ipoDocumentsTable);

  const auditResults = [];

  let fileIdx = 0;
  for (const file of files) {
    fileIdx++;
    console.log(`[${fileIdx}/${files.length}] Processing ${file.slice(0, 16)}...`);
    const filePath = path.join(storageDir, file);
    const buffer = fs.readFileSync(filePath);
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");

    let textSnippet = "";
    let extractedDocType = "RHP";

    try {
      const parser = new PDFParse({ data: buffer });
      const parseResult = await parser.getText({ first: 25 });
      textSnippet = (parseResult.text || "").slice(0, 10000); // first 10k chars
      await parser.destroy();
    } catch (err: any) {
      console.warn(`Failed parsing PDF ${file}:`, err.message);
      textSnippet = "";
    }

    // Determine document type properly
    const upperText = textSnippet.toUpperCase();
    if (upperText.includes("RED HERRING PROSPECTUS") || upperText.includes(" RHP ")) {
      extractedDocType = "RHP";
    } else if (upperText.includes("UPDATED DRAFT") || upperText.includes("UDRHP")) {
      extractedDocType = "UDRHP";
    } else if (upperText.includes("DRAFT RED HERRING PROSPECTUS") || upperText.includes(" DRHP ")) {
      extractedDocType = "DRHP";
    } else if (upperText.includes("PROSPECTUS") && !upperText.includes("RED HERRING") && !upperText.includes("DRAFT")) {
      extractedDocType = "PROSPECTUS";
    } else if (upperText.includes("ANCHOR ALLOCATION") || upperText.includes("ANCHOR INVESTOR") || upperText.includes("ANCHOR NOTICE")) {
      extractedDocType = "ANCHOR_NOTICE";
    }

    // Extract CIN if present (Pattern: [LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6})
    const cinMatch = textSnippet.match(/\b([LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6})\b/i);
    const detectedCin = cinMatch ? cinMatch[1].toUpperCase() : null;

    // Extract Legal Name
    const legalMatch = textSnippet.match(/(?:Name of (?:our|the) Company|Issuer Legal Name|COMPANY IDENTITY)\s*[:=\-]?\s*([A-Z0-9\s&()'-]{4,60}Limited)/i) ||
      textSnippet.slice(0, 3000).match(/([A-Z0-9\s&()'-]{4,60}\s+(?:LIMITED|PRIVATE LIMITED))/);
    const extractedLegalName = legalMatch ? legalMatch[1].replace(/\s+/g, " ").trim() : null;

    // Match to canonical IPO
    let matchedIpo: any = null;
    let matchMethod = "NONE";

    // 1. Existing DB linkage by document hash or URL
    const inDb = existingDocs.find(d => d.documentHash === hash || (d.documentUrl && d.documentUrl.includes(hash)));
    if (inDb) {
      matchedIpo = allIpos.find(i => i.id === inDb.ipoId);
      if (matchedIpo) {
        matchMethod = `Existing DB Document (${inDb.ipoId})`;
      }
    }

    // 2. By CIN
    if (!matchedIpo && detectedCin) {
      const compByCin = allCompanies.find(c => c.cin && c.cin.toUpperCase() === detectedCin);
      if (compByCin) {
        matchedIpo = allIpos.find(i => i.companyId === compByCin.id);
        if (matchedIpo) matchMethod = `CIN Match (${detectedCin})`;
      }
    }

    // 3. By extracted legal name token matching
    if (!matchedIpo && extractedLegalName) {
      const stopWords = new Set(["limited", "ltd", "private", "pvt", "solutions", "technologies", "services", "industries", "india"]);
      const nameTokens = extractedLegalName
        .toLowerCase()
        .replace(/[^a-z0-9]/g, " ")
        .split(/\s+/)
        .filter(t => t.length >= 3 && !stopWords.has(t));

      if (nameTokens.length > 0) {
        for (const ipo of allIpos) {
          const ipoTokens = ipo.name
            .toLowerCase()
            .replace(/[^a-z0-9]/g, " ")
            .split(/\s+/)
            .filter((t: string) => t.length >= 3 && !stopWords.has(t));

          if (ipoTokens.length > 0) {
            const overlap = nameTokens.filter(t => ipoTokens.includes(t));
            if (nameTokens.length === 1 && overlap.length === 1 && ipoTokens.length === 1) {
              matchedIpo = ipo;
              matchMethod = `Legal Name Match (${extractedLegalName})`;
              break;
            } else if (nameTokens.length >= 2 && overlap.length >= 2 && overlap.length >= ipoTokens.length * 0.7) {
              matchedIpo = ipo;
              matchMethod = `Legal Name Match (${extractedLegalName})`;
              break;
            }
          }
        }
      }
    }

    auditResults.push({
      file,
      hash,
      sizeBytes: buffer.length,
      detectedCin,
      extractedLegalName,
      docType: extractedDocType,
      matchedIpoId: matchedIpo ? matchedIpo.id : null,
      matchedIpoName: matchedIpo ? matchedIpo.name : null,
      matchMethod,
      inIpoDocuments: !!inDb,
      existingDocId: inDb?.id || null,
      existingIpoId: inDb?.ipoId || null,
    });
  }

  console.log("AUDIT RESULTS TABLE:");
  console.log("-------------------------------------------------------------------------------------------------------------------------------------------------");
  console.log("Hash / File                   Matched IPO ID        Doc Type    In DB?  Extracted Legal Name / Method");
  console.log("-------------------------------------------------------------------------------------------------------------------------------------------------");
  for (const r of auditResults) {
    const fileCol = (r.file.slice(0, 12) + "..." + r.file.slice(-8)).padEnd(25);
    const ipoCol = (r.matchedIpoId || "UNMATCHED").padEnd(21).slice(0, 21);
    const typeCol = r.docType.padEnd(11).slice(0, 11);
    const inDbCol = (r.inIpoDocuments ? "YES" : "NO").padEnd(7);
    const methodCol = r.extractedLegalName ? `${r.extractedLegalName} | ${r.matchMethod}` : r.matchMethod;
    console.log(`${fileCol} ${ipoCol} ${typeCol} ${inDbCol} ${methodCol}`);
  }
  console.log("-------------------------------------------------------------------------------------------------------------------------------------------------");

  const matchedCount = auditResults.filter(r => r.matchedIpoId).length;
  const unmatchedCount = auditResults.filter(r => !r.matchedIpoId).length;
  console.log(`\nMatched PDFs:   ${matchedCount} / ${auditResults.length}`);
  console.log(`Unmatched PDFs: ${unmatchedCount} / ${auditResults.length}`);

  process.exit(0);
}

main().catch(err => {
  console.error("Audit error:", err);
  process.exit(1);
});
