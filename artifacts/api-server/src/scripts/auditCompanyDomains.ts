import "../loadEnv";
import { db, companiesTable, companyLogosTable, iposTable } from "@workspace/db";
import { eq, or, and, isNotNull } from "drizzle-orm";
import { logger } from "../lib/logger";

export async function auditCompanyDomains(): Promise<void> {
  console.log("\n=============================================================");
  console.log("PRODUCTION DOMAIN & LOGO SQL AUDIT REPORT");
  console.log("=============================================================\n");

  const companies = await db.select().from(companiesTable);
  const logos = await db.select().from(companyLogosTable);

  const logoMap = new Map<string, typeof companyLogosTable.$inferSelect>();
  for (const l of logos) {
    if (l.companyId) {
      logoMap.set(l.companyId, l);
    }
  }

  let totalCompanies = companies.length;
  let unverifiedWithNonNullDomain: any[] = [];
  let guessedOrFallbackSources: any[] = [];
  let lowConfidenceDomains: any[] = [];
  let logoDomainMismatches: any[] = [];

  for (const comp of companies) {
    // 1. Flag: verified = false but company_domain NOT NULL
    if (comp.domainVerified === false && comp.companyDomain != null) {
      unverifiedWithNonNullDomain.push(comp);
    }

    // 2. Flag: source = guessed or fallback
    if (comp.domainSource === "guessed" || comp.domainSource === "fallback" || comp.domainSource === "REJECTED_GUESS") {
      guessedOrFallbackSources.push(comp);
    }

    // 3. Flag: confidence < 85 but company_domain NOT NULL
    if ((comp.domainConfidence ?? 0) < 85 && comp.companyDomain != null) {
      lowConfidenceDomains.push(comp);
    }

    // 4. Flag: company canonical domain != logo domain
    const linkedLogo = logoMap.get(comp.id);
    if (linkedLogo && linkedLogo.companyDomain !== comp.companyDomain) {
      logoDomainMismatches.push({
        companyId: comp.id,
        legalName: comp.legalName,
        companyDomain: comp.companyDomain,
        logoDomain: linkedLogo.companyDomain,
      });
    }
  }

  console.log(`Total Companies Audited:                       ${totalCompanies}`);
  console.log(`Unverified with Non-Null Domain Flags:        ${unverifiedWithNonNullDomain.length}`);
  console.log(`Guessed/Fallback Source Flags:                 ${guessedOrFallbackSources.length}`);
  console.log(`Low Confidence Domain Flags (< 85):            ${lowConfidenceDomains.length}`);
  console.log(`Logo-Domain Mismatch Flags:                    ${logoDomainMismatches.length}\n`);

  if (unverifiedWithNonNullDomain.length > 0) {
    console.log("--- Unverified Companies with Non-Null Domain ---");
    for (const c of unverifiedWithNonNullDomain) {
      console.log(`ID: ${c.id} | Name: ${c.legalName} | Domain: ${c.companyDomain} | Source: ${c.domainSource}`);
    }
    console.log("\n");
  }

  if (lowConfidenceDomains.length > 0) {
    console.log("--- Low Confidence Domains (< 85) ---");
    for (const c of lowConfidenceDomains) {
      console.log(`ID: ${c.id} | Name: ${c.legalName} | Domain: ${c.companyDomain} | Confidence: ${c.domainConfidence}`);
    }
    console.log("\n");
  }

  if (logoDomainMismatches.length > 0) {
    console.log("--- Logo-Domain Mismatches ---");
    for (const m of logoDomainMismatches) {
      console.log(`Company: ${m.legalName} | Company Domain: ${m.companyDomain} | Logo Domain: ${m.logoDomain}`);
    }
    console.log("\n");
  }

  console.log("=============================================================\n");
}

auditCompanyDomains()
  .catch((err) => {
    console.error("Audit failed:", err);
  });
