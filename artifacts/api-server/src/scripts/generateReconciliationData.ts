import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import fs from "fs";
import path from "path";
import crypto from "crypto";

async function main() {
  console.log("Generating reconciliation report (JSON & CSV)...");

  // 1. Fetch all 572 IPOs with company and document joins
  const allIpos = await db
    .select({
      ipoId: iposTable.id,
      name: iposTable.name,
      type: iposTable.type,
      status: iposTable.status,
      companyId: iposTable.companyId,
      ipoLogoUrl: iposTable.logoUrl,
      companyDomain: iposTable.companyDomain,
      pipelineStatus: iposTable.pipelineStatus,
      pipelineReason: iposTable.pipelineReason,
      // joined from companies
      compName: companiesTable.legalName,
      compDomain: companiesTable.companyDomain,
      compVerified: companiesTable.domainVerified,
      compLogoUrl: companiesTable.logoUrl,
      compSourceUrl: companiesTable.domainSourceUrl,
    })
    .from(iposTable)
    .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
    .orderBy(asc(iposTable.id));

  // 2. Fetch all documents
  const allDocs = await db.select().from(ipoDocumentsTable);
  const docMap = new Map<string, typeof allDocs[0]>();
  for (const doc of allDocs) {
    if (doc.ipoId && !docMap.has(doc.ipoId)) {
      docMap.set(doc.ipoId, doc);
    }
  }

  // Build rows
  const rows = allIpos.map((ipo) => {
    const doc = docMap.get(ipo.ipoId);
    const documentUrl = doc?.documentUrl || doc?.originalUrl || doc?.finalUrl || ipo.compSourceUrl || null;
    const logoUrl = ipo.compLogoUrl || ipo.ipoLogoUrl || null;
    
    // Determine effective stage and reason
    let stage = ipo.pipelineStatus || "pending";
    let reason = ipo.pipelineReason || "Not evaluated in current cycle";

    if (logoUrl) {
      stage = "ready";
      reason = "Verified domain and stored logo present";
    } else if (!ipo.companyId) {
      stage = "missing_company";
      reason = "No canonical company linked";
    } else if (!documentUrl) {
      stage = "missing_document";
      reason = ipo.pipelineReason || "No verified offer document discovered in authorized filings";
    } else if (!ipo.compVerified) {
      stage = "unverified_domain";
      reason = ipo.pipelineReason || "Extracted domain confidence below verification threshold";
    } else {
      stage = "missing_logo";
      reason = ipo.pipelineReason || "Domain verified but durable logo resolution failed";
    }

    return {
      ipo_id: ipo.ipoId,
      ipo_name: ipo.name,
      company_id: ipo.companyId || null,
      stage,
      reason,
      document_url: documentUrl,
      logo_url: logoUrl,
    };
  });

  // Write JSON
  const outputDir = path.resolve(process.cwd(), "artifacts/api-server/storage");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const jsonPath = path.join(outputDir, "reconciliation_report.json");
  fs.writeFileSync(jsonPath, JSON.stringify(rows, null, 2), "utf8");
  console.log(`Saved reconciliation JSON to: ${jsonPath} (${rows.length} rows)`);

  // Write CSV
  const csvHeaders = ["ipo_id", "ipo_name", "company_id", "stage", "reason", "document_url", "logo_url"];
  const csvLines = [
    csvHeaders.join(","),
    ...rows.map((r) =>
      [
        `"${r.ipo_id}"`,
        `"${(r.ipo_name || "").replace(/"/g, '""')}"`,
        `"${r.company_id || ""}"`,
        `"${r.stage}"`,
        `"${(r.reason || "").replace(/"/g, '""')}"`,
        `"${r.document_url || ""}"`,
        `"${r.logo_url || ""}"`,
      ].join(",")
    ),
  ];
  const csvPath = path.join(outputDir, "reconciliation_report.csv");
  fs.writeFileSync(csvPath, csvLines.join("\n"), "utf8");
  console.log(`Saved reconciliation CSV to: ${csvPath}`);

  // 3. Metadata for saved PDFs
  const pdfStorageDir = path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs");
  const pdfFiles = fs.existsSync(pdfStorageDir)
    ? fs.readdirSync(pdfStorageDir).filter((f) => f.endsWith(".pdf"))
    : [];

  const pdfMetadata = [];
  for (const file of pdfFiles) {
    const fullPath = path.join(pdfStorageDir, file);
    const stat = fs.statSync(fullPath);
    const buf = fs.readFileSync(fullPath);
    const checksum = crypto.createHash("sha256").update(buf).digest("hex");

    // Match with ipoDocumentsTable
    const matchingDoc = allDocs.find(
      (d) =>
        d.documentHash === checksum ||
        d.id?.includes(checksum.slice(0, 16)) ||
        d.documentUrl?.includes(file) ||
        d.originalUrl?.includes(file)
    );

    pdfMetadata.push({
      local_filename: file,
      file_size_bytes: stat.size,
      checksum_sha256: checksum,
      original_source_url: matchingDoc?.originalUrl || matchingDoc?.documentUrl || matchingDoc?.finalUrl || null,
      linked_ipo_id: matchingDoc?.ipoId || null,
      document_type: matchingDoc?.documentType || "DRHP/RHP",
      created_at: matchingDoc?.uploadedAt || stat.birthtime,
    });
  }

  const pdfMetaPath = path.join(outputDir, "saved_pdfs_metadata.json");
  fs.writeFileSync(pdfMetaPath, JSON.stringify(pdfMetadata, null, 2), "utf8");
  console.log(`Saved PDFs metadata to: ${pdfMetaPath} (${pdfMetadata.length} files)`);

  const pdfMetaCsvHeaders = [
    "local_filename",
    "file_size_bytes",
    "checksum_sha256",
    "original_source_url",
    "linked_ipo_id",
    "document_type",
  ];
  const pdfMetaCsvLines = [
    pdfMetaCsvHeaders.join(","),
    ...pdfMetadata.map((m) =>
      [
        `"${m.local_filename}"`,
        m.file_size_bytes,
        `"${m.checksum_sha256}"`,
        `"${m.original_source_url || ""}"`,
        `"${m.linked_ipo_id || ""}"`,
        `"${m.document_type || ""}"`,
      ].join(",")
    ),
  ];
  const pdfMetaCsvPath = path.join(outputDir, "saved_pdfs_metadata.csv");
  fs.writeFileSync(pdfMetaCsvPath, pdfMetaCsvLines.join("\n"), "utf8");
  console.log(`Saved PDFs metadata CSV to: ${pdfMetaCsvPath}`);

  process.exit(0);
}

main().catch((err) => {
  console.error("Error generating reconciliation data:", err);
  process.exit(1);
});
