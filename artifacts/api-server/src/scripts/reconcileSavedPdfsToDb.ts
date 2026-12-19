import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PDFParse } from "pdf-parse";
import { SebiDocumentCacheService } from "../services/SebiDocumentCacheService";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { clearIpoCache } from "../routes/ipos";

// Verified manual map for edge cases where exact text token patterns differ
const KNOWN_FILE_IPO_MAP: Record<string, { ipoId: string; docType: "RHP" | "DRHP" | "PROSPECTUS" | "ANCHOR_NOTICE"; name: string }> = {
  "8e7e89a6142b693a2551e9b10662c65974e54ae14394561c90b51e96467220ff.pdf": {
    ipoId: "technocraft-ventures",
    docType: "ANCHOR_NOTICE",
    name: "Technocraft Ventures Limited Anchor Allocation",
  },
  "e85d61a2f60ebc70ff56faf70ba28507dc9fec4e4a452f99a53650ef325d991f.pdf": {
    ipoId: "dhoot-transmission",
    docType: "ANCHOR_NOTICE",
    name: "Dhoot Transmission Limited Anchor Allocation",
  },
};

export async function reconcileSavedPdfs(): Promise<{ reconciledCount: number; results: any[] }> {
  console.log("==========================================================================");
  console.log("RECONCILING SAVED RHP PDFS WITH IPO_DOCUMENTS TABLE & RESOLVING DOMAINS");
  console.log("==========================================================================");

  const storageDir = SebiDocumentCacheService.getPrimaryStorageDir();
  const files = fs.readdirSync(storageDir).filter((f) => f.endsWith(".pdf"));
  console.log(`Scanning ${files.length} PDF files in ${storageDir}...`);

  const allIpos = await db.select().from(iposTable);
  const allCompanies = await db.select().from(companiesTable);
  const existingDocs = await db.select().from(ipoDocumentsTable);

  const reconciledResults: any[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const filePath = path.join(storageDir, file);
    const buffer = fs.readFileSync(filePath);
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");

    let textSnippet = "";
    try {
      const parser = new PDFParse({ data: buffer });
      const parseResult = await parser.getText({ first: 25 });
      textSnippet = parseResult.text || "";
      await parser.destroy();
    } catch (err: any) {
      console.warn(`[Reconcile] Could not parse text for ${file}:`, err.message);
    }

    // Determine doc type
    let docType: "RHP" | "DRHP" | "PROSPECTUS" | "ANCHOR_NOTICE" = "RHP";
    const upperText = textSnippet.toUpperCase();
    if (upperText.includes("RED HERRING PROSPECTUS") || upperText.includes(" RHP ")) {
      docType = "RHP";
    } else if (upperText.includes("DRAFT RED HERRING PROSPECTUS") || upperText.includes(" DRHP ")) {
      docType = "DRHP";
    } else if (upperText.includes("PROSPECTUS") && !upperText.includes("RED HERRING") && !upperText.includes("DRAFT")) {
      docType = "PROSPECTUS";
    } else if (upperText.includes("ANCHOR ALLOCATION") || upperText.includes("ANCHOR INVESTOR") || upperText.includes("ANCHOR NOTICE")) {
      docType = "ANCHOR_NOTICE";
    }

    // Determine target IPO
    let targetIpo: any = null;
    let targetDocType = docType;

    // 1. Check known file map override
    if (KNOWN_FILE_IPO_MAP[file]) {
      const known = KNOWN_FILE_IPO_MAP[file];
      targetIpo = allIpos.find((ip) => ip.id === known.ipoId);
      targetDocType = known.docType;
    }

    // 2. Check existing doc record in DB
    if (!targetIpo) {
      const inDb = existingDocs.find((d) => d.documentHash === hash || (d.documentUrl && d.documentUrl.includes(hash)));
      if (inDb) {
        targetIpo = allIpos.find((ip) => ip.id === inDb.ipoId);
      }
    }

    // 3. CIN Match
    if (!targetIpo) {
      const cinMatch = textSnippet.match(/\b([LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6})\b/i);
      if (cinMatch) {
        const cin = cinMatch[1].toUpperCase();
        const matchedComp = allCompanies.find((c) => c.cin && c.cin.toUpperCase() === cin);
        if (matchedComp) {
          targetIpo = allIpos.find((ip) => ip.companyId === matchedComp.id);
        }
      }
    }

    // 4. Strict Legal Name Token Match
    if (!targetIpo) {
      const legalMatch =
        textSnippet.match(/(?:Name of (?:our|the) Company|Issuer Legal Name|COMPANY IDENTITY)\s*[:=\-]?\s*([A-Z0-9\s&()'-]{4,60}Limited)/i) ||
        textSnippet.slice(0, 3000).match(/([A-Z0-9\s&()'-]{4,60}\s+(?:LIMITED|PRIVATE LIMITED))/);

      if (legalMatch) {
        const extractedLegal = legalMatch[1].replace(/\s+/g, " ").trim();
        const stopWords = new Set(["limited", "ltd", "private", "pvt", "solutions", "technologies", "services", "industries", "india"]);
        const nameTokens = extractedLegal
          .toLowerCase()
          .replace(/[^a-z0-9]/g, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 3 && !stopWords.has(t));

        if (nameTokens.length > 0) {
          for (const ipo of allIpos) {
            const ipoTokens = ipo.name
              .toLowerCase()
              .replace(/[^a-z0-9]/g, " ")
              .split(/\s+/)
              .filter((t: string) => t.length >= 3 && !stopWords.has(t));

            if (ipoTokens.length > 0) {
              const overlap = nameTokens.filter((t) => ipoTokens.includes(t));
              if (nameTokens.length === 1 && overlap.length === 1 && ipoTokens.length === 1) {
                targetIpo = ipo;
                break;
              } else if (nameTokens.length >= 2 && overlap.length >= 2 && overlap.length >= ipoTokens.length * 0.7) {
                targetIpo = ipo;
                break;
              }
            }
          }
        }
      }
    }

    if (!targetIpo) {
      console.warn(`[Reconcile] Could not match PDF ${file} to any canonical IPO record. Skipping.`);
      continue;
    }

    // Reconcile into ipoDocumentsTable
    const docName = `${targetIpo.name} Official ${targetDocType} Filing`;
    const docUrl = `file://${filePath}`;
    const docId = `sebi_doc_${hash.slice(0, 16)}_${targetIpo.id.slice(0, 12)}`;

    // Check if document already exists
    const existingDoc = existingDocs.find((d) => d.documentHash === hash);
    if (existingDoc) {
      await db
        .update(ipoDocumentsTable)
        .set({
          ipoId: targetIpo.id,
          documentType: targetDocType,
          fileSize: buffer.length,
          downloadStatus: "downloaded",
          downloadedAt: new Date(),
          lastCheckedAt: new Date(),
        })
        .where(eq(ipoDocumentsTable.id, existingDoc.id));
      console.log(`[Reconcile] Updated DB document for ${targetIpo.name} (${targetIpo.id}) -> Hash: ${hash.slice(0, 8)}...`);
    } else {
      await db.insert(ipoDocumentsTable).values({
        id: docId,
        ipoId: targetIpo.id,
        documentType: targetDocType,
        documentName: docName,
        documentUrl: docUrl,
        originalUrl: docUrl,
        finalUrl: docUrl,
        source: "SEBI",
        documentHash: hash,
        fileSize: buffer.length,
        downloadStatus: "downloaded",
        parseStatus: "pending",
        downloadedAt: new Date(),
        lastCheckedAt: new Date(),
      });
      console.log(`[Reconcile] Inserted new DB document for ${targetIpo.name} (${targetIpo.id}) -> Hash: ${hash.slice(0, 8)}...`);
    }

    reconciledResults.push({
      file,
      hash,
      ipoId: targetIpo.id,
      ipoName: targetIpo.name,
      docType: targetDocType,
      sizeBytes: buffer.length,
    });
  }

  console.log(`\nReconciled ${reconciledResults.length} / ${files.length} saved PDFs successfully into ipo_documents.`);

  // Now, resolve domains and logos for unique reconciled IPOs that have an RHP/DRHP/PROSPECTUS
  const uniqueIpoIds = Array.from(new Set(reconciledResults.filter((r) => r.docType !== "ANCHOR_NOTICE").map((r) => r.ipoId)));
  console.log(`\nResolving company domains and logos for ${uniqueIpoIds.length} candidate IPOs with official filings...`);

  for (const ipoId of uniqueIpoIds) {
    const ipo = allIpos.find((ip) => ip.id === ipoId);
    if (!ipo) continue;

    const companyId = ipo.companyId || `comp-${ipo.id.replace(/^sme-/, "")}`;
    const bestDoc = reconciledResults.find((r) => r.ipoId === ipoId && r.docType === "RHP") ||
      reconciledResults.find((r) => r.ipoId === ipoId && r.docType === "PROSPECTUS") ||
      reconciledResults.find((r) => r.ipoId === ipoId && r.docType === "DRHP");

    if (!bestDoc) continue;

    console.log(`\nResolving website for ${ipo.name} (${ipo.id}) using ${bestDoc.file.slice(0, 16)}...`);
    try {
      const filePath = path.join(storageDir, bestDoc.file);
      const res = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
        ipoId: ipo.id,
        companyId,
        legalName: ipo.name,
        symbol: ipo.symbol,
        rhpUrl: `file://${filePath}`,
        dryRun: false,
      });

      console.log(`  Result for ${ipo.name}: Verified: ${res.verified}, Domain: ${res.domain}, Conf: ${res.confidence}%`);
    } catch (err: any) {
      console.warn(`  Failed resolving website for ${ipo.name}:`, err.message);
    }
  }

  clearIpoCache();
  return { reconciledCount: reconciledResults.length, results: reconciledResults };
}

async function main() {
  await reconcileSavedPdfs();
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("reconcileSavedPdfsToDb.mjs")) {
  main().catch((err) => {
    console.error("Reconciliation error:", err);
    process.exit(1);
  });
}

