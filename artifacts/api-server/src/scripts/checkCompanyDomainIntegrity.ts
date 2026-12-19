import "../loadEnv";
import { db, companiesTable, iposTable } from "@workspace/db";
import fs from "fs";
import path from "path";
import { BLOCKED_DOMAINS } from "../services/logo/domainUtils";

async function checkCompanyDomainIntegrity() {
  console.log("========================================================");
  console.log("RUNNING DATA INTEGRITY & CODE AUDIT CHECK");
  console.log("========================================================\n");

  // 1. Audit production runtime code for static company_domains.json imports
  const srcDir = path.resolve(__dirname, "../");
  let legacyImportsFound = 0;

  function scanDir(dir: string) {
    const files = fs.readdirSync(dir);
    for (const f of files) {
      const fullPath = path.join(dir, f);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        if (!f.includes("scripts") && !f.includes("node_modules")) {
          scanDir(fullPath);
        }
      } else if (f.endsWith(".ts") || f.endsWith(".js")) {
        const content = fs.readFileSync(fullPath, "utf-8");
        if (content.includes("company_domains.json") || content.includes("companyDomains")) {
          legacyImportsFound++;
          console.log(`[WARNING: LEGACY CODE IMPORT] ${fullPath}`);
        }
      }
    }
  }

  scanDir(srcDir);

  // 2. Database Companies & Domain Audit
  const allCompanies = await db.select().from(companiesTable);
  const allIpos = await db.select().from(iposTable);

  let verifiedCount = 0;
  let unverifiedCount = 0;
  let missingDomainCount = 0;
  let blockedRejectedCount = 0;
  let logoDevSuccess = 0;
  let officialWebsiteSuccess = 0;
  let initialsFallback = 0;
  let exposedTokensFound = 0;

  for (const comp of allCompanies) {
    if (!comp.companyDomain) {
      missingDomainCount++;
    } else if (BLOCKED_DOMAINS.has(comp.companyDomain)) {
      blockedRejectedCount++;
    } else if (comp.domainVerified && (comp.domainConfidence ?? 0) >= 85) {
      verifiedCount++;
    } else {
      unverifiedCount++;
    }
  }

  for (const ipo of allIpos) {
    if (ipo.logoUrl?.includes("token=") || ipo.logoUrl?.includes("sk_") || ipo.logoUrl?.includes("pk_")) {
      exposedTokensFound++;
    }

    if (ipo.logoSource === "logo_dev") {
      logoDevSuccess++;
    } else if (ipo.logoSource === "official_website") {
      officialWebsiteSuccess++;
    } else {
      initialsFallback++;
    }
  }

  const verifiedCoverage = allCompanies.length > 0
    ? ((verifiedCount / allCompanies.length) * 100).toFixed(1)
    : "0.0";

  console.log("========================================================");
  console.log("FINAL PRODUCTION DOMAIN INTEGRITY REPORT");
  console.log("========================================================");
  console.log(`Total Companies in Database:       ${allCompanies.length}`);
  console.log(`Total IPO Records in Database:     ${allIpos.length}`);
  console.log(`Verified Official Domains:        ${verifiedCount}`);
  console.log(`Unverified Domains:                ${unverifiedCount}`);
  console.log(`Missing Domains:                   ${missingDomainCount}`);
  console.log(`Blocked/Wrong Domains Rejected:    ${blockedRejectedCount}`);
  console.log(`--------------------------------------------------------`);
  console.log(`Logo.dev Success:                  ${logoDevSuccess}`);
  console.log(`Official Website Logo Success:     ${officialWebsiteSuccess}`);
  console.log(`Initials Fallback:                 ${initialsFallback}`);
  console.log(`Verified Domain Coverage:          ${verifiedCoverage}%`);
  console.log(`--------------------------------------------------------`);
  console.log(`Legacy JSON Runtime Imports:       ${legacyImportsFound}`);
  console.log(`Exposed API Tokens in DB URLs:     ${exposedTokensFound}`);
  console.log("========================================================\n");

  if (legacyImportsFound === 0 && exposedTokensFound === 0) {
    console.log("SUCCESS: 0 legacy JSON runtime imports and 0 exposed secret tokens!");
  } else {
    console.warn("ATTENTION: Clean up remaining imports or exposed tokens before production release.");
  }

  process.exit(0);
}

checkCompanyDomainIntegrity().catch((err) => console.error(err));
