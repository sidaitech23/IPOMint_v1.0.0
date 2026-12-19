import "../loadEnv";
import { db, iposTable, companiesTable, companyLogosTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { normalizeDomain } from "../services/logo/domainUtils";

export interface DomainLogoIssue {
  companyId: string;
  legalName: string;
  brandName: string | null;
  canonicalDomain: string | null;
  logoDomain: string | null;
  domainVerified: boolean;
  logoVerified: boolean;
  issueTypes: string[];
}

export async function checkCompanyDomainLogoConsistency(): Promise<DomainLogoIssue[]> {
  const allCompanies = await db.select().from(companiesTable);
  const allLogos = await db.select().from(companyLogosTable);
  const allIpos = await db.select().from(iposTable);

  const issues: DomainLogoIssue[] = [];

  for (const comp of allCompanies) {
    const issueTypes: string[] = [];

    const canonicalDom = comp.companyDomain ? normalizeDomain(comp.companyDomain) : null;
    const linkedIpo = allIpos.find((i) => i.companyId === comp.id);
    const logoRecord = linkedIpo ? allLogos.find((l) => l.ipoId === linkedIpo.id) : null;
    const logoDom = logoRecord?.companyDomain ? normalizeDomain(logoRecord.companyDomain) : (linkedIpo?.companyDomain ? normalizeDomain(linkedIpo.companyDomain) : null);

    // Check 1: Missing domain
    if (!canonicalDom) {
      issueTypes.push("DOMAIN_MISSING");
    }

    // Check 2: Unverified domain
    if (canonicalDom && !comp.domainVerified) {
      issueTypes.push("DOMAIN_UNVERIFIED");
    }

    // Check 3: Logo domain mismatch
    if (canonicalDom && logoDom && canonicalDom !== logoDom) {
      issueTypes.push("LOGO_DOMAIN_MISMATCH");
    }

    // Check 4: Verified logo on unverified domain
    if (!comp.domainVerified && logoRecord?.verificationStatus === "verified") {
      issueTypes.push("VERIFIED_LOGO_ON_UNVERIFIED_DOMAIN");
    }

    // Check 5: Company not linked to IPO
    if (!linkedIpo) {
      issueTypes.push("COMPANY_NOT_LINKED");
    }

    // Check 6: Logo stale
    if (logoRecord?.verificationStatus === "stale_domain") {
      issueTypes.push("LOGO_STALE");
    }

    // Check 7: Specific known wrong domains (e.g. Rays of Belief has raysofbelief.com instead of momsbelief.com)
    if (comp.legalName.toLowerCase().includes("rays of belief") && canonicalDom === "raysofbelief.com") {
      issueTypes.push("WRONG_DOMAIN");
    }

    if (issueTypes.length > 0) {
      issues.push({
        companyId: comp.id,
        legalName: comp.legalName,
        brandName: comp.brandName ?? null,
        canonicalDomain: comp.companyDomain,
        logoDomain: logoRecord?.companyDomain ?? linkedIpo?.companyDomain ?? null,
        domainVerified: !!comp.domainVerified,
        logoVerified: !!logoRecord?.verificationStatus,
        issueTypes,
      });
    }
  }

  return issues;
}

async function runStandaloneCheck() {
  console.log("========================================================");
  console.log("CHECKING POSTGRESQL COMPANY DOMAIN & LOGO CONSISTENCY");
  console.log("========================================================\n");

  const issues = await checkCompanyDomainLogoConsistency();

  console.log(`Total Flagged Issues: ${issues.length}\n`);
  console.log("| Company | Brand Name | Canonical Domain | Logo Domain | Verified | Issues |");
  console.log("| :--- | :--- | :--- | :--- | :---: | :--- |");
  for (const i of issues.slice(0, 20)) {
    console.log(`| ${i.legalName} | ${i.brandName || "N/A"} | ${i.canonicalDomain || "N/A"} | ${i.logoDomain || "N/A"} | ${i.domainVerified} | ${i.issueTypes.join(", ")} |`);
  }

  process.exit(0);
}

if (require.main === module) {
  runStandaloneCheck().catch((err) => console.error(err));
}
