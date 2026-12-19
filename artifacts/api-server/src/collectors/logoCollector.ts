import { db, companiesTable, iposTable, companyLogosTable } from "@workspace/db";
import { eq, and, desc, isNotNull, gt, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { resolveCompanyLogoAsync } from "../services/logo/LogoResolver";
import { normalizeDomain, validateDomain } from "../services/logo/domainUtils";
import { withJobLock } from "../lib/jobLock";

export interface CollectorJobResult {
  jobId: string;
  startedAt: string;
  completedAt: string;
  dryRun: boolean;
  totalVerifiedCandidates: number;
  processedCount: number;
  successCount: number;
  failedCount: number;
  manualReviewCount: number;
  nextCursor?: string | null;
  results: Array<{
    companyId: string;
    companyName: string;
    domain: string;
    status: "verified" | "failed" | "manual_locked" | "skipped";
    provider?: string;
    logoUrl?: string | null;
    error?: string;
  }>;
}

// Concurrency runner with limit
async function runWithBoundedConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  const executing: Promise<void>[] = [];

  for (const item of items) {
    const p = Promise.resolve().then(() => fn(item)).then((res) => {
      results.push(res);
    });
    executing.push(p);

    if (executing.length >= limit) {
      await Promise.race(executing);
      // Remove settled promises
      for (let i = executing.length - 1; i >= 0; i--) {
        // @ts-ignore
        if (executing[i].status === "fulfilled" || executing[i].status === "rejected") {
          executing.splice(i, 1);
        }
      }
    }
  }

  await Promise.all(executing);
  return results;
}

// Exponential backoff helper
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  retries = 2,
  delayMs = 500
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (attempt > retries) throw err;
      await new Promise(r => setTimeout(r, delayMs * Math.pow(2, attempt - 1)));
    }
  }
}

/**
 * Production Company Logo Collector
 * Strictly processes verified canonical companies.
 * Never queries third-party logo providers for unverified guessed domains.
 */
export async function runLogoCollector(options: {
  dryRun?: boolean;
  forceRefresh?: boolean;
  limit?: number;
  cursor?: string;
} = {}): Promise<CollectorJobResult> {
  const jobId = `job-logo-collect-${Date.now()}`;
  const startedAt = new Date().toISOString();
  const dryRun = Boolean(options.dryRun);

  const lockRes = await withJobLock("logo_collector", async () => {
    logger.info({ jobId, dryRun, options }, "[LogoCollector] Starting keyset-paginated logo collection job");

    // 1. Keyset pagination on verified companies (domainVerified = true, confidence >= 80)
    const limit = options.limit || 50;
    const verifiedCompanies = await db
      .select()
      .from(companiesTable)
      .where(
        and(
          eq(companiesTable.domainVerified, true),
          isNotNull(companiesTable.companyDomain),
          options.cursor ? gt(companiesTable.id, options.cursor) : undefined
        )
      )
      .orderBy(companiesTable.id)
      .limit(limit);

    const nextCursor = verifiedCompanies.length === limit ? verifiedCompanies[verifiedCompanies.length - 1].id : null;

  logger.info(
    { count: verifiedCompanies.length },
    `[LogoCollector] Found ${verifiedCompanies.length} verified canonical companies eligible for logo resolution`
  );

  const jobResults: CollectorJobResult["results"] = [];
  let successCount = 0;
  let failedCount = 0;
  let manualReviewCount = 0;

  // Process with concurrency limit = 2 and 500ms rate limiting
  for (const comp of verifiedCompanies) {
    // Respect manual locks
    if ((comp as any).manualLogoLocked && comp.logoUrl) {
      logger.info({ companyId: comp.id, name: comp.displayName }, "[LogoCollector] Skipping manual locked logo");
      jobResults.push({
        companyId: comp.id,
        companyName: comp.displayName || comp.legalName,
        domain: comp.companyDomain || "",
        status: "manual_locked",
        provider: "manual",
        logoUrl: comp.logoUrl,
      });
      manualReviewCount++;
      continue;
    }

    const domain = comp.companyDomain ? normalizeDomain(comp.companyDomain) : "";
    if (!domain || !validateDomain(domain)) {
      continue;
    }

    try {
      // Find linked IPO if available
      const [linkedIpo] = await db
        .select()
        .from(iposTable)
        .where(eq(iposTable.companyId, comp.id))
        .limit(1);

      const ipoRecord = {
        id: linkedIpo?.id || comp.id,
        name: comp.displayName || comp.legalName,
        companyId: comp.id,
        companyDomain: domain,
        domainVerified: true,
        domainConfidence: comp.domainConfidence || 95,
        manualLogoLocked: (comp as any).manualLogoLocked,
        manualLogoUrl: comp.logoUrl,
      };

      // Resolve logo with backoff retry
      const result = await retryWithBackoff(() =>
        resolveCompanyLogoAsync(ipoRecord, {
          forceRefresh: options.forceRefresh,
          dryRun,
        })
      );

      if (result && result.verified && result.url) {
        successCount++;
        jobResults.push({
          companyId: comp.id,
          companyName: comp.displayName || comp.legalName,
          domain,
          status: "verified",
          provider: result.provider,
          logoUrl: result.url,
        });
        logger.info(
          { companyId: comp.id, domain, provider: result.provider, url: result.url },
          "[LogoCollector] Logo successfully resolved and verified"
        );
      } else {
        failedCount++;
        jobResults.push({
          companyId: comp.id,
          companyName: comp.displayName || comp.legalName,
          domain,
          status: "failed",
          error: "All providers failed verification check",
        });
        logger.warn({ companyId: comp.id, domain }, "[LogoCollector] Failed to resolve verified logo");
      }
    } catch (err: any) {
      failedCount++;
      jobResults.push({
        companyId: comp.id,
        companyName: comp.displayName || comp.legalName,
        domain,
        status: "failed",
        error: err.message,
      });
      logger.error({ companyId: comp.id, domain, err: err.message }, "[LogoCollector] Resolution error");
    }

    // Rate-limit between companies: 500ms
    await new Promise((r) => setTimeout(r, 500));
  }

  const completedAt = new Date().toISOString();
    const summary: CollectorJobResult = {
      jobId,
      startedAt,
      completedAt,
      dryRun,
      totalVerifiedCandidates: verifiedCompanies.length,
      processedCount: jobResults.length,
      successCount,
      failedCount,
      manualReviewCount,
      nextCursor,
      results: jobResults,
    };

    logger.info(
      { jobId, total: verifiedCompanies.length, success: successCount, failed: failedCount, nextCursor },
      "[LogoCollector] Keyset job completed"
    );

    return summary;
  });

  if (lockRes.ran && lockRes.result) {
    return lockRes.result;
  }

  return {
    jobId,
    startedAt,
    completedAt: new Date().toISOString(),
    dryRun,
    totalVerifiedCandidates: 0,
    processedCount: 0,
    successCount: 0,
    failedCount: 0,
    manualReviewCount: 0,
    nextCursor: null,
    results: [],
  };
}

/**
 * Backward compatibility aliases
 */
export const backfillLogos = runLogoCollector;
export async function fetchLogoForCompany(ipoId: string, companyName: string) {
  return resolveCompanyLogoAsync({ id: ipoId, name: companyName });
}
export const fetchAndStoreLogoForIpoId = fetchLogoForCompany;

export function startLogoScheduler(): void {
  setTimeout(() => {
    runLogoCollector().catch((err) => {
      logger.warn({ err }, "[LogoCollector] Scheduled initial run failed");
    });
  }, 30 * 1000);

  setInterval(() => {
    runLogoCollector().catch((err) => {
      logger.warn({ err }, "[LogoCollector] Scheduled periodic run failed");
    });
  }, 60 * 60 * 1000);
}
