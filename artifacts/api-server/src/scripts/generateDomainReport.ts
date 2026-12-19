import "../loadEnv";
import { db, companiesTable, iposTable } from "@workspace/db";

export async function generateDomainReport() {
  const allCompanies = await db.select().from(companiesTable);
  const allIpos = await db.select().from(iposTable);

  const ipoByCompanyId = new Map<string, typeof allIpos[0]>();
  for (const ipo of allIpos) {
    if (ipo.companyId) {
      ipoByCompanyId.set(ipo.companyId, ipo);
    }
  }

  const successCompanies: Array<{
    id: string;
    legalName: string;
    domain: string;
    confidence: number;
    source: string;
    logoSource: string;
    ipoStatus: string;
  }> = [];

  const fallbackCompanies: Array<{
    id: string;
    legalName: string;
    domain: string | null;
    reason: string;
    logoSource: string;
    ipoStatus: string;
  }> = [];

  let verifiedCount = 0;
  let unverifiedCount = 0;

  // Current IPO categories
  let currentTotal = 0;
  let currentVerified = 0;
  let currentUnresolved = 0;

  for (const comp of allCompanies) {
    const ipo = ipoByCompanyId.get(comp.id);
    const ipoStatus = ipo?.status ?? "HISTORICAL";
    const nameStr = comp.legalName || comp.displayName || comp.id || "Unknown Company";
    const isCurrent = ["UPCOMING", "LIVE", "CLOSED"].includes(ipoStatus.toUpperCase()) && !ipoStatus.toUpperCase().includes("LISTED");

    if (isCurrent) {
      currentTotal++;
    }

    const isVerified = comp.domainVerified && (comp.domainConfidence ?? 0) >= 85 && !!comp.companyDomain;

    if (isVerified) {
      verifiedCount++;
      if (isCurrent) currentVerified++;

      successCompanies.push({
        id: comp.id,
        legalName: nameStr,
        domain: comp.companyDomain!,
        confidence: comp.domainConfidence ?? 0,
        source: comp.domainSource ?? "OFFICIAL_FILING",
        logoSource: ipo?.logoSource ?? "logo_dev",
        ipoStatus,
      });
    } else {
      unverifiedCount++;
      if (isCurrent) currentUnresolved++;

      let reason = "UNVERIFIED_DOMAIN";
      if (!comp.companyDomain) {
        reason = "NO_DOCUMENT_OR_OFFICIAL_URL";
      } else if ((comp.domainConfidence ?? 0) < 85) {
        reason = `LOW_CONFIDENCE (${comp.domainConfidence ?? 0}%)`;
      }

      fallbackCompanies.push({
        id: comp.id,
        legalName: nameStr,
        domain: comp.companyDomain || null,
        reason,
        logoSource: ipo?.logoSource ?? "initials",
        ipoStatus,
      });
    }
  }

  console.log("\n========================================================");
  console.log("PRODUCTION COMPANY DOMAIN & LOGO RESOLUTION REPORT");
  console.log("========================================================\n");

  console.log(`TOTAL COMPANIES IN DATABASE:    ${allCompanies.length}`);
  console.log(`VERIFIED OFFICIAL DOMAINS:      ${verifiedCount}`);
  console.log(`UNVERIFIED / INITIALS FALLBACK: ${unverifiedCount}`);
  console.log(`OVERALL DOMAIN COVERAGE:        ${allCompanies.length > 0 ? ((verifiedCount / allCompanies.length) * 100).toFixed(1) : "0.0"}%\n`);

  console.log(`CURRENT IPO ISSUERS SCOPE:      ${currentTotal}`);
  console.log(`CURRENT IPO VERIFIED DOMAINS:   ${currentVerified}`);
  console.log(`CURRENT IPO UNRESOLVED:         ${currentUnresolved}`);
  console.log(`CURRENT IPO DOMAIN COVERAGE:    ${currentTotal > 0 ? ((currentVerified / currentTotal) * 100).toFixed(1) : "0.0"}%\n`);

  console.log("========================================================");
  console.log(`1. SUCCESS COMPANY DOMAIN LIST (VERIFIED CANONICAL) [Total: ${successCompanies.length}]`);
  console.log("========================================================");
  console.table(
    successCompanies.slice(0, 30).map((c) => ({
      "Legal Name": String(c.legalName).substring(0, 32),
      "Official Domain": c.domain,
      "Confidence": `${c.confidence}%`,
      "Source": c.source,
      "Logo": c.logoSource,
      "Status": c.ipoStatus,
    }))
  );
  if (successCompanies.length > 30) {
    console.log(`... and ${successCompanies.length - 30} more verified companies.`);
  }

  console.log("\n========================================================");
  console.log(`2. FALLBACK / UNRESOLVED COMPANY LIST (INITIALS GATED) [Total: ${fallbackCompanies.length}]`);
  console.log("========================================================");
  console.table(
    fallbackCompanies.slice(0, 30).map((c) => ({
      "Legal Name": String(c.legalName).substring(0, 32),
      "Candidate/State": c.domain ?? "NULL",
      "Gating Reason": c.reason,
      "Logo Fallback": c.logoSource,
      "Status": c.ipoStatus,
    }))
  );
  if (fallbackCompanies.length > 30) {
    console.log(`... and ${fallbackCompanies.length - 30} more fallback companies.`);
  }

  return {
    totalCompanies: allCompanies.length,
    verifiedCount,
    unverifiedCount,
    currentTotal,
    currentVerified,
    currentUnresolved,
    successCompanies,
    fallbackCompanies,
  };
}

if (process.env.IS_SCRIPT === "true") {
  generateDomainReport()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
