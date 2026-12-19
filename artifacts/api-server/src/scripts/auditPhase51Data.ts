import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";
import fs from "fs";
import path from "path";

async function runSql(rawQuery: string): Promise<any[]> {
  const result = await db.execute(sql.raw(rawQuery));
  if (Array.isArray(result)) return result;
  if ((result as any).rows) return (result as any).rows;
  return [];
}

async function auditData() {
  console.log("=== TASK 1: LOGO RECONCILIATION AUDIT ===");

  // 1. Verified company domains
  const verifiedDomains = await runSql(
    "SELECT id, legal_name, company_domain, domain_verified, domain_source FROM companies WHERE domain_verified = true ORDER BY legal_name ASC"
  );
  console.log(`1. Verified company domains count: ${verifiedDomains.length}`);
  verifiedDomains.forEach(r => console.log(`   - [${r.id}] ${r.legal_name} -> ${r.company_domain} (src: ${r.domain_source})`));

  // 2. Company logo records in company_logos
  const logosRes = await runSql(
    "SELECT id, company_id, ipo_id, company_domain, logo_url, cached_logo_url, source, verification_status, confidence_score, mime_type FROM company_logos ORDER BY company_id ASC"
  );
  console.log(`2. Total company_logos records in table: ${logosRes.length}`);
  const verifiedLogos = logosRes.filter(r => r.verification_status === "verified");
  console.log(`   - Verified company_logos records (verification_status = 'verified'): ${verifiedLogos.length}`);

  // 3. Local logo storage directories check
  const storageDir = path.resolve(process.cwd(), "storage/logos");
  console.log(`3. Local logo storage directory: ${storageDir}`);
  let localFiles: string[] = [];
  if (fs.existsSync(storageDir)) {
    localFiles = fs.readdirSync(storageDir);
    console.log(`   - Files in storage/logos: ${localFiles.length} files:`, localFiles);
  }

  // Check which company_logos have actual files
  let verifiedWithFiles = 0;
  let missingFiles = 0;
  for (const l of verifiedLogos) {
    const targetFile = l.cached_logo_url ? path.basename(l.cached_logo_url) : "";
    const existsInStorage = targetFile && fs.existsSync(path.join(storageDir, targetFile));
    if (existsInStorage) {
      verifiedWithFiles++;
    } else {
      missingFiles++;
      console.log(`   - MISSING FILE for verified logo [${l.id}]: cached_logo_url=${l.cached_logo_url}`);
    }
  }
  console.log(`   - Verified logos with accessible files: ${verifiedWithFiles}`);
  console.log(`   - Verified logos with missing files: ${missingFiles}`);

  // 4. Check companies table logo_url / logo_status
  const compWithLogo = await runSql(
    "SELECT id, legal_name, company_domain, logo_url, logo_confidence, domain_verified FROM companies WHERE logo_url IS NOT NULL"
  );
  console.log(`4. Companies with logo_url populated: ${compWithLogo.length}`);
  const compVerifiedWithLogo = compWithLogo.filter(r => r.domain_verified);
  console.log(`   - Verified companies with logo_url: ${compVerifiedWithLogo.length}`);

  // 5. IPOs displaying verified logos vs fallback
  const iposRes = await runSql(
    `SELECT i.id, i.symbol, i.name, i.status, i.open_date, i.close_date, i.type, c.id as company_id, c.legal_name, c.logo_url, c.domain_verified
     FROM ipos i
     LEFT JOIN companies c ON i.company_id = c.id`
  );
  const iposDisplayingVerifiedLogo = iposRes.filter(r => r.logo_url && r.domain_verified);
  const iposFallback = iposRes.filter(r => !r.logo_url || !r.domain_verified);
  console.log(`5. IPOs displaying verified logos: ${iposDisplayingVerifiedLogo.length}`);
  console.log(`6. IPOs using initials fallback: ${iposFallback.length}`);
  console.log(`   (Total IPOs: ${iposRes.length})`);

  // Stale logo records
  const unverifiedWithLogo = compWithLogo.filter(r => !r.domain_verified);
  console.log(`7. Stale logo records (companies with unverified logo_url from old scrapes): ${unverifiedWithLogo.length}`);


  console.log("\n=== TASK 3: SUBSCRIPTION COVERAGE AUDIT ===");
  const subSnapshots = await runSql(
    "SELECT id, ipo_id, captured_at, qib, nii, retail, employee, total, day_number, source FROM ipo_subscription_history ORDER BY captured_at DESC"
  );
  console.log(`Total subscription snapshots in ipo_subscription_history: ${subSnapshots.length}`);

  const distinctSubIpos = await runSql(
    `SELECT DISTINCT s.ipo_id, i.symbol, i.name, i.status, i.open_date, i.close_date, i.listing_date
     FROM ipo_subscription_history s
     JOIN ipos i ON s.ipo_id = i.id`
  );
  console.log(`Distinct IPOs with subscription history snapshots: ${distinctSubIpos.length}`);

  // Check subscriptions table (live/summary table)
  const liveSubs = await runSql(
    "SELECT ipo_id, retail, qib, nii, b_nii, s_nii, employee, shareholder, total, is_final, source, last_successful_at FROM subscriptions"
  );
  console.log(`Total rows in subscriptions table: ${liveSubs.length}`);

  // Categorize all 282 IPOs by live computed status
  let openCount = 0;
  let upcomingCount = 0;
  let closedCount = 0;
  const openIposList: any[] = [];
  const upcomingIposList: any[] = [];
  const closedIposList: any[] = [];

  for (const ipo of iposRes) {
    const computed = computeLiveStatus(ipo.open_date, ipo.close_date, ipo.status);
    if (computed === "live") {
      openCount++;
      openIposList.push(ipo);
    } else if (computed === "upcoming") {
      upcomingCount++;
      upcomingIposList.push(ipo);
    } else {
      closedCount++;
      closedIposList.push(ipo);
    }
  }

  console.log(`\nIPO Classification according to live dates:`);
  console.log(`   - Currently Open & Eligible for live bidding: ${openCount}`);
  openIposList.forEach(r => console.log(`     * [${r.symbol}] ${r.name} (${r.type}) [${r.open_date} - ${r.close_date}]`));
  console.log(`   - Upcoming (bidding not started): ${upcomingCount}`);
  console.log(`   - Closed / Listed: ${closedCount}`);

  // Coverage against eligible IPOs
  const eligibleWithHistory = distinctSubIpos.filter(d => openIposList.some(o => o.id === d.ipo_id));
  console.log(`Subscription coverage for currently open IPOs: ${eligibleWithHistory.length} / ${openCount}`);

  const closedWithHistory = distinctSubIpos.filter(d => closedIposList.some(c => c.id === d.ipo_id));
  console.log(`Subscription coverage for closed/listed IPOs: ${closedWithHistory.length} / ${closedCount}`);


  console.log("\n=== TASK 4: GMP COVERAGE AUDIT ===");
  const gmpCount = await runSql("SELECT COUNT(*) as total FROM ipo_gmp_history");
  console.log(`Total GMP history records: ${gmpCount[0]?.total}`);

  const gmpIpos = await runSql(
    `SELECT i.id, i.symbol, i.name, i.type, i.status, COUNT(g.id) as snapshots,
            MIN(g.recorded_at) as first_recorded, MAX(g.recorded_at) as last_recorded
     FROM ipo_gmp_history g
     JOIN ipos i ON g.ipo_id = i.id
     GROUP BY i.id, i.symbol, i.name, i.type, i.status
     ORDER BY snapshots DESC`
  );
  console.log(`Distinct IPOs with GMP history: ${gmpIpos.length}`);

  let mainboardGmp = 0;
  let smeGmp = 0;
  let activeGmp = 0;
  let closedGmp = 0;
  gmpIpos.forEach(r => {
    const isSme = (r.type || "").toUpperCase().includes("SME") || (r.name || "").toUpperCase().includes("SME");
    if (isSme) smeGmp++; else mainboardGmp++;
    const computed = computeLiveStatus(r.open_date, r.close_date, r.status);
    if (computed === "live" || computed === "upcoming") activeGmp++;
    else closedGmp++;
  });
  console.log(`   - Mainboard IPOs with GMP: ${mainboardGmp}`);
  console.log(`   - SME IPOs with GMP: ${smeGmp}`);
  console.log(`   - Active/Upcoming IPOs with GMP: ${activeGmp}`);
  console.log(`   - Closed/Listed IPOs with GMP: ${closedGmp}`);

  // Duplicate GMP snapshots check
  const dupGmp = await runSql(
    `SELECT ipo_id, recorded_at, COUNT(*) as c
     FROM ipo_gmp_history
     GROUP BY ipo_id, recorded_at
     HAVING COUNT(*) > 1`
  );
  console.log(`Duplicate GMP snapshots (same ipo_id + recorded_at): ${dupGmp.length}`);

  const lastGmp = await runSql("SELECT MAX(recorded_at) as latest FROM ipo_gmp_history");
  console.log(`Latest GMP snapshot timestamp: ${lastGmp[0]?.latest}`);

  process.exit(0);
}

auditData().catch(err => {
  console.error("Audit error:", err);
  process.exit(1);
});
