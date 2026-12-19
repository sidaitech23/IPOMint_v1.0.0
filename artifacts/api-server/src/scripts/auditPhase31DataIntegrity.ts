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

async function runAudit() {
  console.log("================================================================================");
  console.log("PHASE 3.1: INDEPENDENT PRODUCTION DATA INTEGRITY & EVIDENCE AUDIT");
  console.log("================================================================================\n");

  // ---------------------------------------------------------------------------
  // 1. ALL COMPANIES WITH domain_verified = true
  // ---------------------------------------------------------------------------
  console.log("--- TASK 1: QUERY ALL RECORDS WITH domain_verified = true ---");
  const verifiedCompanies = await db
    .select({
      companyId: companiesTable.id,
      legalName: companiesTable.legalName,
      displayName: companiesTable.displayName,
      cin: companiesTable.cin,
      domain: companiesTable.companyDomain,
      officialWebsite: companiesTable.officialWebsite,
      confidence: companiesTable.domainConfidence,
      source: companiesTable.domainSource,
      candidateDomain: companiesTable.candidateDomain,
      candidateStatus: companiesTable.candidateStatus,
      candidateConfidence: companiesTable.candidateConfidence,
      createdAt: companiesTable.createdAt,
      updatedAt: companiesTable.updatedAt,
    })
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));

  console.log(`Found ${verifiedCompanies.length} records where domain_verified = true.\n`);

  // For each verified company, find related IPOs, document filings, and domain history
  const enrichedVerified = [];
  for (const comp of verifiedCompanies) {
    const relatedIpos = await db
      .select({
        id: iposTable.id,
        name: iposTable.name,
        symbol: iposTable.symbol,
        status: iposTable.status,
        companyDomain: iposTable.companyDomain,
      })
      .from(iposTable)
      .where(eq(iposTable.companyId, comp.companyId));

    const targetIpoIds = relatedIpos.map((i) => i.id).concat([comp.companyId.replace("comp-", "")]);
    const relatedDocs = targetIpoIds.length > 0
      ? await db
          .select({
            id: ipoDocumentsTable.id,
            documentType: ipoDocumentsTable.documentType,
            documentName: ipoDocumentsTable.documentName,
            documentUrl: ipoDocumentsTable.documentUrl,
            downloadStatus: ipoDocumentsTable.downloadStatus,
            parseStatus: ipoDocumentsTable.parseStatus,
            publishedAt: ipoDocumentsTable.publishedAt,
          })
          .from(ipoDocumentsTable)
          .where(inArray(ipoDocumentsTable.ipoId, targetIpoIds))
      : [];

    const history = await db
      .select()
      .from(companyDomainHistoryTable)
      .where(eq(companyDomainHistoryTable.companyId, comp.companyId))
      .orderBy(desc(companyDomainHistoryTable.changedAt));

    enrichedVerified.push({
      comp,
      ipos: relatedIpos,
      docs: relatedDocs,
      latestHistory: history[0] || null,
      historyCount: history.length,
    });
  }

  // Display Task 1 Table
  console.log(
    "Company ID | Legal Name | CIN | Domain | Confidence | Source | Source URL | Evidence Page | Related IPO ID | Verification Status"
  );
  console.log("-".repeat(140));
  for (const item of enrichedVerified) {
    const c = item.comp;
    const ipoIds = item.ipos.map((i) => i.id).join(", ") || "NONE";
    const srcUrl = item.docs[0]?.documentUrl || item.latestHistory?.newSource || "N/A";
    const docType = item.docs[0]?.documentType || c.source || "N/A";
    console.log(
      `${c.companyId} | ${c.legalName} | ${c.cin || "N/A"} | ${c.domain} | ${c.confidence} | ${c.source} | ${srcUrl} | Page ? | ${ipoIds} | ${c.confidence >= 85 ? "VERIFIED" : "UNVERIFIED/SUSPECT"}`
    );
  }
  console.log("\n");

  // ---------------------------------------------------------------------------
  // TASK 3: RECONCILE 588 -> 590 companies, 4 -> 10 verified, 255 -> 260 populated
  // ---------------------------------------------------------------------------
  console.log("--- TASK 3: RECONCILING HISTORICAL METRICS AND IDENTIFYING EXACT RECORDS ---");
  // Check all domain history rows ordered by date desc
  const allHistory = await db
    .select()
    .from(companyDomainHistoryTable)
    .orderBy(desc(companyDomainHistoryTable.changedAt));

  console.log(`Total rows in company_domain_history: ${allHistory.length}`);
  console.log("Recent History Entries:");
  console.table(
    allHistory.slice(0, 15).map((h) => ({
      id: h.id,
      companyId: h.companyId,
      oldDomain: h.oldDomain,
      newDomain: h.newDomain,
      newSource: h.newSource,
      confidence: h.confidence,
      reason: h.reason,
      changedAt: h.changedAt,
    }))
  );

  // Check any company with ID starting with test- or comp-test
  const testCompaniesInDb = await db
    .select({
      id: companiesTable.id,
      legalName: companiesTable.legalName,
      companyDomain: companiesTable.companyDomain,
      domainVerified: companiesTable.domainVerified,
      domainConfidence: companiesTable.domainConfidence,
      createdAt: companiesTable.createdAt,
    })
    .from(companiesTable)
    .where(
      or(
        sql`id LIKE 'test-%'`,
        sql`id LIKE 'comp-test%'`,
        sql`legal_name LIKE '%Test%'`,
        sql`legal_name LIKE '%Apex Dynamics%'`
      )
    );

  console.log(`\nTest companies found in companiesTable: ${testCompaniesInDb.length}`);
  console.table(testCompaniesInDb);

  // Check test IPOs in iposTable
  const testIposInDb = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      updatedAt: iposTable.updatedAt,
    })
    .from(iposTable)
    .where(
      or(
        sql`id LIKE 'test-%'`,
        sql`id LIKE 'ipo-test%'`,
        sql`name LIKE '%Test%'`,
        sql`name LIKE '%Apex Dynamics%'`
      )
    );
  console.log(`\nTest IPOs found in iposTable: ${testIposInDb.length}`);
  console.table(testIposInDb);

  // Check test documents in ipoDocumentsTable
  const testDocsInDb = await db
    .select({
      id: ipoDocumentsTable.id,
      ipoId: ipoDocumentsTable.ipoId,
      documentName: ipoDocumentsTable.documentName,
      documentUrl: ipoDocumentsTable.documentUrl,
    })
    .from(ipoDocumentsTable)
    .where(
      or(
        sql`id LIKE 'test-%'`,
        sql`id LIKE 'doc-test%'`,
        sql`document_name LIKE '%Test%'`,
        sql`document_name LIKE '%Apex Dynamics%'`
      )
    );
  console.log(`\nTest Documents found in ipoDocumentsTable: ${testDocsInDb.length}`);
  console.table(testDocsInDb);

  // ---------------------------------------------------------------------------
  // TASK 2: AUDIT TECHNOCRAFT VENTURES
  // ---------------------------------------------------------------------------
  console.log("\n--- TASK 2: AUDIT TECHNOCRAFT VENTURES ---");
  const technocraftComp = await db
    .select()
    .from(companiesTable)
    .where(
      or(
        eq(companiesTable.id, "comp-technocraft-ventures"),
        sql`normalized_name LIKE '%technocraft%'`
      )
    );
  console.log("Technocraft Company Row(s):", technocraftComp);

  const technocraftDocs = await db
    .select()
    .from(ipoDocumentsTable)
    .where(sql`document_url LIKE '%technocraft%' OR document_name LIKE '%technocraft%'`);
  console.log("Technocraft Documents:", technocraftDocs);

  // ---------------------------------------------------------------------------
  // TASK 1 CONTINUED: DUPLICATE COMPANIES & INCORRECT IPO ASSOCIATIONS
  // ---------------------------------------------------------------------------
  console.log("\n--- DUPLICATE COMPANIES AUDIT ---");
  const duplicatesByName = await db.execute(sql`
    SELECT normalized_name, count(*) as count, array_agg(id) as ids, array_agg(legal_name) as names
    FROM companies
    WHERE normalized_name IS NOT NULL AND normalized_name != ''
    GROUP BY normalized_name
    HAVING count(*) > 1
    ORDER BY count DESC
    LIMIT 20
  `);
  console.log("Duplicate Companies by normalized_name:", (duplicatesByName as any).rows);

  const orphanedIpos = await db.execute(sql`
    SELECT i.id, i.name, i.company_id
    FROM ipos i
    LEFT JOIN companies c ON i.company_id = c.id
    WHERE i.company_id IS NOT NULL AND c.id IS NULL
  `);
  console.log("Orphaned IPOs (pointing to non-existent companies):", (orphanedIpos as any).rows?.length);

  const iposWithoutCompany = await db.execute(sql`
    SELECT count(*) as count FROM ipos WHERE company_id IS NULL OR company_id = ''
  `);
  console.log("IPOs with NULL company_id:", (iposWithoutCompany as any).rows?.[0]?.count);

  // ---------------------------------------------------------------------------
  // TASK 6: LOCAL PDF CACHE INSPECTION (SHA-256, URL, Evidence)
  // ---------------------------------------------------------------------------
  console.log("\n--- TASK 6: LOCAL PDF CACHE AND EVIDENCE INSPECTION ---");
  const cacheDir = path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs");
  if (fs.existsSync(cacheDir)) {
    const files = fs.readdirSync(cacheDir);
    console.log(`Files in sebi_pdfs storage directory (${files.length} files):`);
    for (const f of files) {
      const fullPath = path.join(cacheDir, f);
      const stat = fs.statSync(fullPath);
      const buf = fs.readFileSync(fullPath);
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      console.log(`- ${f} | Size: ${stat.size} bytes | SHA256: ${hash}`);
    }
  } else {
    console.log("Cache directory not found at:", cacheDir);
  }

  // ---------------------------------------------------------------------------
  // TASK 7: METRICS SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n--- TASK 7: SYSTEM AUDIT METRICS ---");
  const [totalCompaniesRes] = await db.select({ count: sql<number>`count(*)` }).from(companiesTable);
  const [uniqueNormNamesRes] = await db.select({ count: sql<number>`count(distinct normalized_name)` }).from(companiesTable);
  const [totalIposRes] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);
  const [verifiedDomainsRes] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));
  const [populatedDomainsRes] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(isNotNull(companiesTable.companyDomain));

  console.log(`- Total Companies: ${totalCompaniesRes.count}`);
  console.log(`- Unique Legal Entities (distinct normalized_name): ${uniqueNormNamesRes.count}`);
  console.log(`- Total IPOs: ${totalIposRes.count}`);
  console.log(`- Total Verified Domains (in DB flag): ${verifiedDomainsRes.count}`);
  console.log(`- Total Populated Domains: ${populatedDomainsRes.count}`);

  process.exit(0);
}

runAudit().catch((err) => {
  console.error("Audit failed:", err);
  process.exit(1);
});
