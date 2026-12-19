import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, companyDomainHistoryTable } from "@workspace/db";
import { eq, inArray, sql } from "drizzle-orm";

export async function runDomainAudit() {
  const results = await db
    .select({
      ipoId: iposTable.id,
      ipoName: iposTable.name,
      status: iposTable.status,
      legalName: companiesTable.legalName,
      brandName: companiesTable.brandName,
      officialWebsite: companiesTable.officialWebsite,
      companyDomain: companiesTable.companyDomain,
      domainVerified: companiesTable.domainVerified,
      domainConfidence: companiesTable.domainConfidence,
      domainSource: companiesTable.domainSource,
      logoUrl: companiesTable.logoUrl,
      logoSource: companiesTable.logoSource,
    })
    .from(iposTable)
    .innerJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
    .where(inArray(iposTable.status, ["upcoming", "live", "closed"]));

  const totalCurrentIssuers = results.length;
  let verifiedCount = 0;
  let unverifiedCount = 0;
  let sebiSourceCount = 0;
  let logoDevCount = 0;
  let logoOfficialWebsiteCount = 0;
  let logoInitialsCount = 0;

  const sampleVerified: any[] = [];
  const sampleUnverified: any[] = [];

  for (const r of results) {
    const isVerified = r.domainVerified === true && (r.domainConfidence ?? 0) >= 85;
    if (isVerified) {
      verifiedCount++;
      if (sampleVerified.length < 10) {
        sampleVerified.push({
          "IPO": r.ipoName,
          "Website": r.officialWebsite,
          "Domain": r.companyDomain,
          "Confidence": `${r.domainConfidence}%`,
          "Source": r.domainSource,
          "Logo": r.logoSource
        });
      }
    } else {
      unverifiedCount++;
      if (sampleUnverified.length < 10) {
        sampleUnverified.push({
          "IPO": r.ipoName,
          "Domain": r.companyDomain || "NULL",
          "Confidence": `${r.domainConfidence ?? 0}%`,
          "Source": r.domainSource || "UNVERIFIED"
        });
      }
    }

    if (r.domainSource && r.domainSource.toUpperCase().includes("SEBI")) {
      sebiSourceCount++;
    }

    if (r.logoSource === "logo_dev" || r.logoSource === "logo.dev") {
      logoDevCount++;
    } else if (r.logoSource === "official_website" || r.logoSource === "official") {
      logoOfficialWebsiteCount++;
    } else {
      logoInitialsCount++;
    }
  }

  console.log("\n==================================================================================");
  console.log("NEON POSTGRESQL DATABASE - SEBI COMPANY DOMAIN VERIFICATION AUDIT REPORT");
  console.log("==================================================================================\n");

  console.log("=== SUMMARY STATS ===");
  console.log(`Total Current IPO Issuers:     ${totalCurrentIssuers}`);
  console.log(`Verified Canonical Domains:    ${verifiedCount} (${totalCurrentIssuers > 0 ? Math.round((verifiedCount / totalCurrentIssuers) * 100) : 0}%)`);
  console.log(`Unverified / Missing:          ${unverifiedCount}`);
  console.log(`SEBI Filing Document Sources:  ${sebiSourceCount}`);
  console.log(`Logo.dev Resolved Logos:       ${logoDevCount}`);
  console.log(`Official Website Logos:        ${logoOfficialWebsiteCount}`);
  console.log(`Initials Fallbacks:            ${logoInitialsCount}`);
  console.log("===================================================\n");

  console.log("=== SAMPLE VERIFIED CANONICAL SEBI DOMAINS (>= 85% CONFIDENCE) ===");
  console.table(sampleVerified);

  console.log("\n=== SAMPLE UNVERIFIED / PENDING DOMAINS (< 85% CONFIDENCE) ===");
  console.table(sampleUnverified);
}

runDomainAudit()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Domain audit failed:", err);
    process.exit(1);
  });
