import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { resolveCompanyLogoAsync } from "../services/logo/LogoResolver";
import {
  normalizeDomain,
  validateDomain,
  deriveDomainFromCompanyName,
  getCompanyInitials,
  verifyCompanyDomainWithScore,
} from "../services/logo/domainUtils";
import companyDomains from "../data/company_domains.json";
import { logger } from "../lib/logger";

const MANUAL_DOMAIN_MAP: Record<string, string> = {};
for (const [key, val] of Object.entries(companyDomains)) {
  MANUAL_DOMAIN_MAP[key.toLowerCase().trim()] = val;
}

export interface RevalidationReport {
  totalChecked: number;
  wrongLogosRejected: number;
  missingDomains: number;
  domainsCorrected: number;
  logoDevSuccesses: number;
  officialWebsiteSuccesses: number;
  manualOverrides: number;
  initialsFallbacks: number;
  manualReviewCount: number;
  finalCoveragePercent: number;
  details: Array<{
    ipoId: string;
    companyName: string;
    domain: string | null;
    domainConfidence: number;
    logoDevResult: string;
    officialWebsiteResult: string;
    finalSource: string;
    finalConfidence: number;
    reason: string;
  }>;
}

export async function revalidateCompanyLogos(force: boolean = false): Promise<RevalidationReport> {
  logger.info(`[Revalidation] Starting company logo revalidation pipeline (force: ${force})...`);

  const allIpos = await db.select().from(iposTable);
  
  const recordsToProcess = force
    ? allIpos
    : allIpos.filter(
        (i) =>
          !i.logoVerified ||
          !i.logoUrl ||
          i.logoSource === "initials" ||
          !i.companyDomain ||
          (i.logoConfidence ?? 0) < 85 ||
          i.logoStatus === "manual_review"
      );

  const report: RevalidationReport = {
    totalChecked: recordsToProcess.length,
    wrongLogosRejected: 0,
    missingDomains: 0,
    domainsCorrected: 0,
    logoDevSuccesses: 0,
    officialWebsiteSuccesses: 0,
    manualOverrides: 0,
    initialsFallbacks: 0,
    manualReviewCount: 0,
    finalCoveragePercent: 0,
    details: [],
  };

  let verifiedCount = 0;

  // Process in batches of 20
  const BATCH_SIZE = 20;
  for (let i = 0; i < recordsToProcess.length; i += BATCH_SIZE) {
    const batch = recordsToProcess.slice(i, i + BATCH_SIZE);

    await Promise.all(
      batch.map(async (ipo) => {
        const nameLower = ipo.name.toLowerCase().trim();
        const isCurated = !!MANUAL_DOMAIN_MAP[nameLower];
        let candidateDomain = MANUAL_DOMAIN_MAP[nameLower] || ipo.companyDomain || deriveDomainFromCompanyName(ipo.name);

        if (candidateDomain) {
          candidateDomain = normalizeDomain(candidateDomain);
        }

        const domainEval = await verifyCompanyDomainWithScore(ipo.name, candidateDomain, isCurated);

        if (!domainEval.domain) {
          report.missingDomains++;
        } else if (ipo.companyDomain !== domainEval.domain) {
          report.domainsCorrected++;
        }

        // Run tier priority resolution
        const logoRes = await resolveCompanyLogoAsync({
          id: ipo.id,
          name: ipo.name,
          companyDomain: domainEval.domain,
          logoSource: ipo.logoSource,
          logoVerified: ipo.logoVerified,
          logoConfidence: ipo.logoConfidence,
          manualLogoLocked: ipo.manualLogoLocked,
          manualLogoUrl: ipo.manualLogoUrl,
          logoUrl: ipo.logoUrl,
          isCuratedManual: isCurated,
        });

        const isVerified = logoRes.verified && !!logoRes.url && logoRes.confidence >= 85;
        const initials = logoRes.fallback || getCompanyInitials(ipo.name);
        const logoStatus = isVerified ? "verified" : domainEval.confidence < 85 ? "manual_review" : "fallback";

        if (logoRes.provider === "manual") {
          report.manualOverrides++;
          verifiedCount++;
        } else if (isVerified && logoRes.provider === "logo_dev") {
          report.logoDevSuccesses++;
          verifiedCount++;
        } else if (isVerified && logoRes.provider === "official_website") {
          report.officialWebsiteSuccesses++;
          verifiedCount++;
        } else {
          report.initialsFallbacks++;
          if (domainEval.confidence < 85) {
            report.manualReviewCount++;
          }
          if (ipo.logoUrl && !isVerified) {
            report.wrongLogosRejected++;
          }
        }

        // Persist verified results to DB
        await db
          .update(iposTable)
          .set({
            companyDomain: domainEval.domain || ipo.companyDomain,
            domainVerified: domainEval.verified,
            domainConfidence: domainEval.confidence,
            domainSource: domainEval.source,
            logoUrl: isVerified ? logoRes.url : null,
            logoSource: logoRes.provider,
            logoVerified: isVerified,
            logoConfidence: isVerified ? logoRes.confidence : 0,
            logoStatus,
            logoFailureReason: isVerified ? null : domainEval.reason || "Low confidence logo match (<85)",
            logoLastChecked: new Date(),
            logoInitial: initials,
          })
          .where(eq(iposTable.id, ipo.id));

        const detail = {
          ipoId: ipo.id,
          companyName: ipo.name,
          domain: domainEval.domain,
          domainConfidence: domainEval.confidence,
          logoDevResult: logoRes.provider === "logo_dev" && isVerified ? "SUCCESS" : "FAILED/SKIPPED",
          officialWebsiteResult: logoRes.provider === "official_website" && isVerified ? "SUCCESS" : "FAILED/SKIPPED",
          finalSource: logoRes.provider,
          finalConfidence: isVerified ? logoRes.confidence : 0,
          reason: isVerified ? "Verified High Confidence" : domainEval.reason || "Initials Fallback",
        };

        report.details.push(detail);

        logger.info(
          `[Revalidate] ${ipo.name} | Domain: ${domainEval.domain} (Conf: ${domainEval.confidence}) | Source: ${logoRes.provider} | Confidence: ${logoRes.confidence}`
        );
      })
    );
  }

  const totalAll = allIpos.length;
  report.finalCoveragePercent = totalAll > 0 ? Math.round((verifiedCount / totalAll) * 100) : 0;

  logger.info({ report }, "[Revalidation] Company logo revalidation completed successfully.");
  return report;
}

if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
  const force = process.argv.includes("--force");
  revalidateCompanyLogos(force)
    .then((res) => {
      console.log("Revalidation Result Summary:", JSON.stringify({ ...res, details: undefined }, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("Revalidation Error:", err);
      process.exit(1);
    });
}
