import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { resolveCompanyLogoAsync } from "../services/logo/LogoResolver";
import { normalizeDomain, validateDomain, deriveDomainFromCompanyName, getCompanyInitials } from "../services/logo/domainUtils";
import companyDomains from "../data/company_domains.json";
import { logger } from "../lib/logger";

// Manual domain overrides lookup
const MANUAL_DOMAIN_MAP: Record<string, string> = {};
for (const [key, val] of Object.entries(companyDomains)) {
  MANUAL_DOMAIN_MAP[key.toLowerCase().trim()] = val;
}

export async function runCompanyLogoBackfill(): Promise<{
  total: number;
  verified: number;
  logoDev: number;
  officialWebsite: number;
  fallback: number;
  failed: number;
}> {
  logger.info("[LogoBackfill] Starting company logo resolution backfill...");

  const allIpos = await db.select().from(iposTable);
  const total = allIpos.length;

  let verified = 0;
  let logoDevCount = 0;
  let officialWebsiteCount = 0;
  let fallbackCount = 0;
  let failedCount = 0;

  for (let i = 0; i < allIpos.length; i++) {
    const ipo = allIpos[i];
    const index = i + 1;
    const nameLower = ipo.name.toLowerCase().trim();

    // 1. Resolve domain
    let domain = MANUAL_DOMAIN_MAP[nameLower] || ipo.companyDomain || deriveDomainFromCompanyName(ipo.name);
    if (domain) {
      domain = normalizeDomain(domain);
      if (!validateDomain(domain)) {
        domain = null;
      }
    }

    // 2. Resolve logo using tier priority (Logo.dev -> Official Website -> Initials)
    const logoResult = await resolveCompanyLogoAsync({
      id: ipo.id,
      name: ipo.name,
      companyDomain: domain,
      logoSource: ipo.logoSource,
      logoVerified: ipo.logoVerified,
      logoUrl: ipo.logoUrl,
    });

    const isVerified = logoResult.verified && !!logoResult.url;
    const initials = getCompanyInitials(ipo.name);

    if (isVerified) {
      verified++;
      if (logoResult.provider === "logo_dev") logoDevCount++;
      else if (logoResult.provider === "official_website") officialWebsiteCount++;
    } else {
      fallbackCount++;
      if (!domain) failedCount++;
    }

    // 3. Update DB
    await db
      .update(iposTable)
      .set({
        companyDomain: domain || ipo.companyDomain,
        logoSource: logoResult.provider,
        logoVerified: isVerified,
        logoLastChecked: new Date(),
        logoInitial: initials,
      })
      .where(eq(iposTable.id, ipo.id));

    logger.info(
      `[${index}/${total}] ${ipo.name} -> Domain: ${domain || "NONE"} | Source: ${logoResult.provider} | Verified: ${isVerified}`
    );

    // Rate limiting delay
    await new Promise((r) => setTimeout(r, 60));
  }

  const report = {
    total,
    verified,
    logoDev: logoDevCount,
    officialWebsite: officialWebsiteCount,
    fallback: fallbackCount,
    failed: failedCount,
  };

  logger.info({ report }, "[LogoBackfill] Completed company logo backfill execution.");
  return report;
}

if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
  runCompanyLogoBackfill()
    .then((res) => {
      console.log("Backfill Result:", JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("Backfill Error:", err);
      process.exit(1);
    });
}
