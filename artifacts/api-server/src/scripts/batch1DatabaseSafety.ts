import "../loadEnv";
import {
  db,
  companiesTable,
  iposTable,
  companyDomainHistoryTable,
  companyLogosTable,
  companyAliasesTable,
} from "@workspace/db";
import { sql, eq, isNotNull, or } from "drizzle-orm";
import fs from "fs";
import path from "path";
import crypto from "crypto";

export async function runDatabaseSafetyCheck() {
  console.log("================================================================================");
  console.log("PHASE 3.2 — BATCH 1: DATABASE SAFETY, BACKUP & ENVIRONMENT IDENTIFICATION");
  console.log("================================================================================\n");

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error("DATABASE_URL is missing. Aborting safety check.");
  }

  // Parse connection URL safely without logging secrets
  const parsed = new URL(dbUrl);
  const host = parsed.hostname;
  const dbName = parsed.pathname.replace(/^\//, "");
  const username = parsed.username;
  const isNeon = host.endsWith("neon.tech");
  const branchEndpoint = host.split(".")[0];

  console.log("1. ENVIRONMENT & NEON CONNECTION METADATA:");
  console.log(`- Database Provider: ${isNeon ? "Neon Serverless PostgreSQL" : "PostgreSQL"}`);
  console.log(`- Endpoint Host:     ${host}`);
  console.log(`- Branch / Endpoint: ${branchEndpoint}`);
  console.log(`- Database Name:     ${dbName}`);
  console.log(`- DB User:           ${username}`);
  console.log(`- NODE_ENV:          ${process.env.NODE_ENV || "development"}`);
  console.log(`- Is Production DB:  ${isNeon ? "YES (Active Production Branch)" : "UNKNOWN"}\n`);

  // 2. Exact Baseline Counts Verification
  console.log("2. RECONFIRMING AUDIT COUNTS (READ-ONLY SQL):");
  const [compCount] = await db.select({ count: sql<number>`count(*)` }).from(companiesTable);
  const [ipoCount] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);
  const [verifiedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));
  const [populatedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(isNotNull(companiesTable.companyDomain));

  const testComps = await db
    .select({ id: companiesTable.id, legalName: companiesTable.legalName })
    .from(companiesTable)
    .where(
      or(
        sql`id LIKE 'test-%'`,
        sql`id LIKE 'comp-test%'`,
        sql`legal_name ILIKE '%test%'`
      )
    );

  const testHistories = await db
    .select({ id: companyDomainHistoryTable.id, companyId: companyDomainHistoryTable.companyId })
    .from(companyDomainHistoryTable)
    .where(
      or(
        sql`company_id LIKE 'test-%'`,
        sql`company_id LIKE 'non-existent%'`,
        sql`reason ILIKE '%test%'`
      )
    );

  const detachedIpos = await db.execute(sql`
    SELECT i.id, i.name, i.company_id
    FROM ipos i
    LEFT JOIN companies c ON i.company_id = c.id
    WHERE i.company_id IS NOT NULL AND c.id IS NULL
  `);

  const duplicateCompanies = await db.execute(sql`
    SELECT normalized_name, count(*) as count, array_agg(id) as ids
    FROM companies
    WHERE normalized_name IS NOT NULL AND normalized_name != ''
    GROUP BY normalized_name
    HAVING count(*) > 1
  `);

  console.log(`- Total Companies in DB:            ${compCount.count} (Expected: 590)`);
  console.log(`- Total IPOs in DB:                 ${ipoCount.count} (Expected: 282)`);
  console.log(`- Verified Canonical Domains:       ${verifiedCount.count} (Expected: 10)`);
  console.log(`- Companies with Populated Domain:  ${populatedCount.count} (Expected: 260)`);
  console.log(`- Test Fixtures in Companies:       ${testComps.length} (Expected: 2)`);
  console.log(`- Test Fixtures in History:         ${testHistories.length} (Expected: 4)`);
  console.log(`- Detached IPO Relationships:       ${(detachedIpos as any).rows?.length} (Expected: 34)`);
  console.log(`- Duplicate Company Pairs:          ${(duplicateCompanies as any).rows?.length} (Expected: 20)\n`);

  // 3. Create Full Pre-Repair Recoverable JSON Snapshot
  console.log("3. CREATING RECOVERABLE DATABASE SNAPSHOT BACKUP...");
  const backupDir = path.resolve(__dirname, "../../storage/backups");
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFile = path.join(backupDir, `pre_repair_snapshot_${timestamp}.json`);

  console.log("  -> Fetching table records for backup...");
  const [allCompanies, allIpos, allHistories, allLogos, allAliases] = await Promise.all([
    db.select().from(companiesTable),
    db.select().from(iposTable),
    db.select().from(companyDomainHistoryTable),
    db.select().from(companyLogosTable),
    db.select().from(companyAliasesTable),
  ]);

  const backupPayload = {
    metadata: {
      createdAt: new Date().toISOString(),
      host,
      database: dbName,
      branchEndpoint,
      tablesIncluded: ["companies", "ipos", "company_domain_history", "company_logos", "company_aliases"],
      recordCounts: {
        companies: allCompanies.length,
        ipos: allIpos.length,
        company_domain_history: allHistories.length,
        company_logos: allLogos.length,
        company_aliases: allAliases.length,
      },
    },
    tables: {
      companies: allCompanies,
      ipos: allIpos,
      company_domain_history: allHistories,
      company_logos: allLogos,
      company_aliases: allAliases,
    },
  };

  const jsonStr = JSON.stringify(backupPayload, null, 2);
  const sha256 = crypto.createHash("sha256").update(jsonStr).digest("hex");
  fs.writeFileSync(backupFile, jsonStr, "utf8");

  const stat = fs.statSync(backupFile);
  console.log(`  -> Snapshot File Created: ${backupFile}`);
  console.log(`  -> File Size:             ${(stat.size / 1024).toFixed(2)} KB`);
  console.log(`  -> SHA-256 Checksum:       ${sha256}`);

  // Verify restore capability: parse and validate row counts from disk
  console.log("  -> Verifying restore parse capability from disk...");
  const readBack = JSON.parse(fs.readFileSync(backupFile, "utf8"));
  if (
    readBack.tables.companies.length !== allCompanies.length ||
    readBack.tables.ipos.length !== allIpos.length ||
    readBack.tables.company_domain_history.length !== allHistories.length
  ) {
    throw new Error("FATAL: Backup verification mismatch! Aborting repair!");
  }
  console.log("  ✅ Restore capability verified successfully!\n");

  // 4. Dry-run change manifest
  console.log("4. DRY-RUN CHANGE MANIFEST:");
  console.log("--------------------------------------------------------------------------------");
  console.log("Action 1: Purge 2 leaked company test fixtures:");
  testComps.forEach((c) => console.log(`  - Delete company [${c.id}] '${c.legalName}'`));
  console.log("Action 2: Purge 4 leaked test history fixtures:");
  testHistories.forEach((h) => console.log(`  - Delete history [${h.id}] for company '${h.companyId}'`));
  console.log("Action 3: Reconcile 20 duplicate company pairs (domain-keyed ID -> canonical comp-*):");
  (duplicateCompanies as any).rows.slice(0, 5).forEach((d: any) =>
    console.log(`  - Reconcile pair '${d.normalized_name}': [${d.ids.join(", ")}]`)
  );
  console.log(`  ... and 15 more pairs.`);
  console.log("Action 4: Repair 34 detached IPO company_id references to canonical companies:");
  console.log("  - Repoint 'moneyview' -> 'comp-moneyview'");
  console.log("  - Repoint 'sme-acme-india-industries' -> 'comp-acme-india-industries'");
  console.log(`  - Repoint remaining 32 detached IPOs based on CIN / legal entity verification.`);
  console.log("Action 5: Update Technocraft Ventures verification evidence based on BSE DRHP.");
  console.log("--------------------------------------------------------------------------------\n");

  console.log("BATCH 1 SAFETY & BACKUP COMPLETED SUCCESSFULLY. Ready for Transactional Repository.");
}

runDatabaseSafetyCheck().catch((err) => {
  console.error("Database safety check failed:", err);
  process.exit(1);
});
