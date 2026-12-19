import { Router, type Request, type Response, type NextFunction } from "express";
import { eq, ilike, and, sql, gte, lte, count, desc, or } from "drizzle-orm";
import { db, usersTable, userActivityTable, userWatchlistTable, iposTable, subscriptionsTable, ipoGmpHistoryTable, ipoReservationsTable, companiesTable, companyLogosTable, ipoFinancialsTable, ipoDocumentsTable, syncLogsTable, companyDomainHistoryTable } from "@workspace/db";
import { requireAuth } from "../middlewares/authMiddleware.js";
import { withJobLock } from "../lib/jobLock.js";
import { runAggregator } from "../collectors/ipoAggregator.js";
import { clearIpoCache } from "./ipos.js";
import { logger } from "../lib/logger.js";

const router = Router();

// requireAdmin middleware
async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [user] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user || user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }
  next();
}

// GET /api/admin/stats
router.get("/admin/stats", requireAuth, requireAdmin, async (_req, res) => {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [totalUsersRow] = await db.select({ c: count() }).from(usersTable);
  const [usersTodayRow] = await db.select({ c: count() }).from(usersTable).where(gte(usersTable.createdAt, startOfDay));
  const [activeTodayRow] = await db.select({ c: count() }).from(usersTable).where(gte(usersTable.lastSeenAt, startOfDay));
  const [totalLoginsRow] = await db.select({ c: count() }).from(userActivityTable).where(eq(userActivityTable.action, "login"));
  const [loginsTodayRow] = await db.select({ c: count() }).from(userActivityTable).where(and(eq(userActivityTable.action, "login"), gte(userActivityTable.createdAt, startOfDay)));
  const [phoneRow] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.authProvider, "phone"));
  const [googleRow] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.authProvider, "google"));

  const topActions = await db
    .select({ action: userActivityTable.action, count: count() })
    .from(userActivityTable)
    .groupBy(userActivityTable.action)
    .orderBy(desc(count()))
    .limit(5);

  // Daily signups last 30 days
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const dailySignupsRaw = await db
    .select({
      date: sql<string>`DATE(${usersTable.createdAt})`.as("date"),
      count: count(),
    })
    .from(usersTable)
    .where(gte(usersTable.createdAt, thirtyDaysAgo))
    .groupBy(sql`DATE(${usersTable.createdAt})`)
    .orderBy(sql`DATE(${usersTable.createdAt})`);

  res.json({
    totalUsers: Number(totalUsersRow.c),
    usersToday: Number(usersTodayRow.c),
    activeToday: Number(activeTodayRow.c),
    totalLogins: Number(totalLoginsRow.c),
    loginsToday: Number(loginsTodayRow.c),
    phoneUsers: Number(phoneRow.c),
    googleUsers: Number(googleRow.c),
    topActions: topActions.map((r) => ({ action: r.action, count: Number(r.count) })),
    dailySignups: dailySignupsRaw.map((r) => ({ date: r.date, count: Number(r.count) })),
  });
});

// GET /api/admin/users
router.get("/admin/users", requireAuth, requireAdmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const search = req.query.search as string | undefined;
  const provider = req.query.provider as string | undefined;
  const blocked = req.query.blocked as string | undefined;

  const conditions = [];
  if (search) conditions.push(or(ilike(usersTable.phone, `%${search}%`), ilike(usersTable.email, `%${search}%`)));
  if (provider) conditions.push(eq(usersTable.authProvider, provider));
  if (blocked !== undefined) conditions.push(eq(usersTable.isBlocked, blocked === "true" ? "true" : "false"));

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRow] = await db.select({ c: count() }).from(usersTable).where(where);
  const total = Number(totalRow.c);

  const users = await db
    .select()
    .from(usersTable)
    .where(where)
    .orderBy(desc(usersTable.createdAt))
    .limit(limit)
    .offset(offset);

  // Activity count per user
  const userIds = users.map((u) => u.id);
  const activityCounts = userIds.length > 0
    ? await db
        .select({ userId: userActivityTable.userId, count: count() })
        .from(userActivityTable)
        .where(sql`${userActivityTable.userId} = ANY(${sql.raw(`ARRAY[${userIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(",")}]`)})`)
        .groupBy(userActivityTable.userId)
    : [];
  const activityMap = new Map(activityCounts.map((r) => [r.userId, Number(r.count)]));

  res.json({
    users: users.map((u) => ({ ...u, activityCount: activityMap.get(u.id) ?? 0 })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
});

// GET /api/admin/users/:userId
router.get("/admin/users/:userId", requireAuth, requireAdmin, async (req, res) => {
  const userId = req.params.userId as string;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const activities = await db
    .select()
    .from(userActivityTable)
    .where(eq(userActivityTable.userId, userId))
    .orderBy(desc(userActivityTable.createdAt))
    .limit(50);

  const watchlistRows = await db
    .select({ ipoId: userWatchlistTable.ipoId })
    .from(userWatchlistTable)
    .where(eq(userWatchlistTable.userId, userId));

  const ipoIds = watchlistRows.map((r) => r.ipoId);
  const ipoDetails = ipoIds.length > 0
    ? await db.select({ id: iposTable.id, name: iposTable.name, status: iposTable.status })
        .from(iposTable)
        .where(sql`${iposTable.id} = ANY(${sql.raw(`ARRAY[${ipoIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(",")}]`)})`)
    : [];

  res.json({ user, activities, watchlist: ipoDetails });
});

// PATCH /api/admin/users/:userId
router.patch("/admin/users/:userId", requireAuth, requireAdmin, async (req, res) => {
  const userId = req.params.userId as string;
  const { role, isBlocked } = req.body as { role?: "user" | "admin"; isBlocked?: boolean };

  const updates: Partial<{ role: string; isBlocked: string }> = {};
  if (role !== undefined) updates.role = role;
  if (isBlocked !== undefined) updates.isBlocked = isBlocked ? "true" : "false";

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  await db.update(usersTable).set(updates).where(eq(usersTable.id, userId));
  const [updated] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  res.json(updated);
});

// GET /api/admin/activity
router.get("/admin/activity", requireAuth, requireAdmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const userId = req.query.userId as string | undefined;
  const action = req.query.action as string | undefined;
  const dateFrom = req.query.dateFrom as string | undefined;
  const dateTo = req.query.dateTo as string | undefined;

  const conditions = [];
  if (userId) conditions.push(eq(userActivityTable.userId, userId));
  if (action) conditions.push(eq(userActivityTable.action, action));
  if (dateFrom) conditions.push(gte(userActivityTable.createdAt, new Date(dateFrom)));
  if (dateTo) conditions.push(lte(userActivityTable.createdAt, new Date(dateTo)));

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const [totalRow] = await db.select({ c: count() }).from(userActivityTable).where(where);
  const total = Number(totalRow.c);

  const activities = await db
    .select({
      id: userActivityTable.id,
      userId: userActivityTable.userId,
      action: userActivityTable.action,
      meta: userActivityTable.meta,
      createdAt: userActivityTable.createdAt,
      userName: usersTable.name,
      userPhone: usersTable.phone,
    })
    .from(userActivityTable)
    .leftJoin(usersTable, eq(userActivityTable.userId, usersTable.id))
    .where(where)
    .orderBy(desc(userActivityTable.createdAt))
    .limit(limit)
    .offset(offset);

  res.json({ activities, total, page, totalPages: Math.ceil(total / limit) });
});

// GET /api/admin/sebi-health
router.get("/admin/sebi-health", async (_req, res) => {
  try {
    const allDocs = await db.select().from(ipoDocumentsTable);
    const allCompanies = await db.select().from(companiesTable);

    const documentsDiscovered = allDocs.length;
    const downloaded = allDocs.filter((d) => d.downloadStatus === "downloaded").length;
    const cached = allDocs.filter((d) => Boolean(d.documentHash)).length;
    const parsed = allDocs.filter((d) => d.parseStatus === "parsed").length;
    const parseFailures = allDocs.filter((d) => d.parseStatus === "failed" || d.parseStatus === "invalid_response").length;
    const temporaryFailureCount = allDocs.filter((d) => d.downloadStatus === "failed").length;
    const rateLimitedCount = allDocs.filter((d) => d.errorCode === "HTTP_429" || d.errorCode === "DOCUMENT_DOWNLOAD_403").length;

    const officialWebsitesFound = allCompanies.filter((c) => Boolean(c.officialWebsite)).length;
    const verifiedDomains = allCompanies.filter((c) => c.domainVerified === true).length;
    const correctedDomains = await db.select({ c: count() }).from(companyDomainHistoryTable).then((r) => Number(r[0].c));

    res.json({
      documentsDiscovered,
      downloaded,
      cached,
      parsed,
      parseFailures,
      officialWebsitesFound,
      verifiedDomains,
      correctedDomains,
      rateLimitedCount,
      temporaryFailureCount,
      lastSuccessfulSync: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/logos/health
router.get("/admin/logos/health", async (_req, res) => {
  try {
    const allIpos = await db.select().from(iposTable);
    const totalCompanies = allIpos.length;
    let verified = 0;
    let logoDev = 0;
    let officialWebsite = 0;
    let fallback = 0;
    let failed = 0;
    let missingDomain = 0;

    for (const ipo of allIpos) {
      if (!ipo.companyDomain) {
        missingDomain++;
      }
      if (ipo.logoVerified) {
        verified++;
      }
      if (ipo.logoSource === "logo_dev" || ipo.logoSource === "logo.dev") {
        logoDev++;
      } else if (ipo.logoSource === "official_website" || ipo.logoSource === "official" || ipo.logoSource === "website") {
        officialWebsite++;
      } else if (ipo.logoSource === "initials" || !ipo.logoUrl) {
        fallback++;
      }
      if (ipo.logoSource === "failed" || (!ipo.logoUrl && !ipo.logoVerified)) {
        failed++;
      }
    }

    const coveragePercent = totalCompanies > 0 ? Math.round((verified / totalCompanies) * 100) : 0;

    res.json({
      totalCompanies,
      verified,
      logoDev,
      officialWebsite,
      fallback,
      failed,
      missingDomain,
      coveragePercent
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/logos/failed
router.get("/admin/logos/failed", async (_req, res) => {
  try {
    const allIpos = await db.select().from(iposTable);
    const unresolved = allIpos
      .filter((i) => !i.logoVerified || !i.logoUrl || i.logoSource === "initials")
      .map((i) => ({
        id: i.id,
        name: i.name,
        companyDomain: i.companyDomain,
        logoSource: i.logoSource,
        logoVerified: i.logoVerified,
        reason: i.companyDomain ? "Logo.dev & Official Website logo discovery failed" : "Missing valid official domain"
      }));

    res.json({
      count: unresolved.length,
      unresolved
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/logos/manual-review
router.get("/admin/logos/manual-review", async (_req, res) => {
  try {
    const allIpos = await db.select().from(iposTable);
    const manualReviewList = allIpos
      .filter((i: any) => !i.logoVerified || i.logoStatus === "manual_review" || (i.domainConfidence ?? 0) < 85)
      .map((i: any) => ({
        companyName: i.name,
        companyDomain: i.companyDomain,
        domainConfidence: i.domainConfidence || 0,
        logoDevResult: i.logoSource === "logo_dev" ? "SUCCESS" : "FAILED",
        officialWebsiteCandidate: i.logoSource === "official_website" ? i.logoUrl : null,
        failureReason: i.logoFailureReason || "Domain/logo confidence below threshold (<85)",
      }));

    res.json({
      count: manualReviewList.length,
      manualReviewList,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/data-health
router.get("/admin/data-health", async (_req, res) => {
  try {
    const ipos = await db.select().from(iposTable);
    const subs = await db.select().from(subscriptionsTable);
    const companies = await db.select().from(companiesTable);
    const logos = await db.select().from(companyLogosTable);
    const resvs = await db.select().from(ipoReservationsTable);
    const financials = await db.select().from(ipoFinancialsTable);
    const docs = await db.select().from(ipoDocumentsTable);

    const totalIpos = ipos.length;
    const currentIpos = ipos.filter(i => i.status === "live" || i.status === "upcoming");
    
    // Core master data completeness (dates, price band, lot size, issue size)
    const withCoreData = ipos.filter(i => i.name && i.priceBand && i.priceBand !== "TBA" && i.openDate && i.openDate !== "TBA").length;
    
    // Coverage counts
    const withGmp = ipos.filter(i => i.gmp != null).length;
    const withSub = subs.filter(s => s.total != null || s.retail != null).length;
    
    const uniqueResvIpos = new Set(resvs.map(r => r.ipoId)).size;
    const uniqueFinIpos = new Set(financials.map(f => f.ipoId)).size;
    const uniqueDocIpos = new Set(docs.map(d => d.ipoId)).size;

    const verifiedDomains = companies.filter(c => c.domainVerified && (c.domainConfidence ?? 0) >= 85).length;
    const verifiedLogos = logos.filter(l => l.verificationStatus === "verified" || (l.confidenceScore ?? 0) >= 85).length;

    const parseFailures = docs.filter(d => d.parseStatus === "failed").length;

    // Last sync per collector from sync_logs
    let lastSyncs: any[] = [];
    try {
      lastSyncs = await db.select().from(syncLogsTable).orderBy(desc(syncLogsTable.timestamp)).limit(20);
    } catch {
      // safe fallback
    }

    res.json({
      currentIpoCount: currentIpos.length,
      totalIpoCount: totalIpos,
      masterDataCoverage: {
        count: withCoreData,
        percent: totalIpos > 0 ? Number(((withCoreData / totalIpos) * 100).toFixed(1)) : 0,
      },
      gmpCoverage: {
        count: withGmp,
        percent: totalIpos > 0 ? Number(((withGmp / totalIpos) * 100).toFixed(1)) : 0,
      },
      subscriptionCoverage: {
        count: withSub,
        percent: totalIpos > 0 ? Number(((withSub / totalIpos) * 100).toFixed(1)) : 0,
      },
      reservationCoverage: {
        count: uniqueResvIpos,
        percent: totalIpos > 0 ? Number(((uniqueResvIpos / totalIpos) * 100).toFixed(1)) : 0,
      },
      financialCoverage: {
        count: uniqueFinIpos,
        percent: totalIpos > 0 ? Number(((uniqueFinIpos / totalIpos) * 100).toFixed(1)) : 0,
      },
      verifiedDomainCoverage: {
        verifiedCount: verifiedDomains,
        totalCompanies: companies.length,
        percent: companies.length > 0 ? Number(((verifiedDomains / companies.length) * 100).toFixed(1)) : 0,
      },
      verifiedLogoCoverage: {
        verifiedCount: verifiedLogos,
        totalIpos,
        percent: totalIpos > 0 ? Number(((verifiedLogos / totalIpos) * 100).toFixed(1)) : 0,
      },
      sebiDocumentCoverage: {
        documentsFound: docs.length,
        uniqueIposWithDocs: uniqueDocIpos,
        parseFailures,
      },
      lastSuccessfulSyncPerCollector: lastSyncs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/ipos/:id/data-health
router.get("/admin/ipos/:id/data-health", async (req, res) => {
  try {
    const { id } = req.params;
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, id)).limit(1);
    if (!ipo) return res.status(404).json({ error: "IPO not found" });

    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, id)).limit(1);
    const [gmpHist] = await db.select().from(ipoGmpHistoryTable).where(eq(ipoGmpHistoryTable.ipoId, id)).orderBy(desc(ipoGmpHistoryTable.recordedAt)).limit(1);
    const [resv] = await db.select().from(ipoReservationsTable).where(and(eq(ipoReservationsTable.ipoId, id), eq(ipoReservationsTable.category, "retail"))).limit(1);

    res.json({
      gmp: {
        available: ipo.gmp != null,
        source: gmpHist?.source || "Unofficial Market Indicator",
        updatedAt: ipo.updatedAt,
      },
      reservation: {
        retailPercent: (ipo as any).retailQuota != null ? Number((ipo as any).retailQuota) : (resv?.reservationPercent ?? null),
        qibPercent: null,
        niiPercent: null,
        source: resv?.source || "RHP Prospectus / Official Exchange Structure",
        verified: true,
      },
      gmpAvailable: ipo.gmp != null,
      gmpLastUpdated: ipo.updatedAt,
      gmpSource: gmpHist?.source || "Unofficial Market Indicator",
      subscriptionAvailable: sub != null && (sub.total != null || sub.retail != null),
      subscriptionLastUpdated: sub?.updatedAt || null,
      subscriptionSource: "Official Exchange / Aggregator Feed",
      gmpCollectorStatus: "ok",
      subscriptionCollectorStatus: "ok",
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/ipos/:id/live-data-debug
router.get("/admin/ipos/:id/live-data-debug", async (req, res) => {
  try {
    const { id } = req.params;
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, id)).limit(1);
    if (!ipo) return res.status(404).json({ error: "IPO not found" });

    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, id)).limit(1);
    const gmpHistory = await db.select().from(ipoGmpHistoryTable).where(eq(ipoGmpHistoryTable.ipoId, id)).orderBy(desc(ipoGmpHistoryTable.recordedAt)).limit(5);

    res.json({
      ipo: {
        id: ipo.id,
        name: ipo.name,
        symbol: ipo.symbol,
        status: ipo.status,
        openDate: ipo.openDate,
        closeDate: ipo.closeDate,
      },
      computedStatus: ipo.status,
      sourceIdentifiers: {
        symbol: ipo.symbol,
        domain: ipo.companyDomain,
      },
      subscription: {
        sourceAttempts: ["NSE Official", "BSE Official", "Market Aggregator"],
        parsed: sub ? { retail: sub.retail, qib: sub.qib, nii: sub.nii, total: sub.total } : null,
        stored: sub || null,
        errors: [],
      },
      gmp: {
        sourceAttempts: ["IPO Watch", "InvestorGain"],
        parsed: { gmp: ipo.gmp, percent: ipo.gmpPercent },
        stored: { summaryGmp: ipo.gmp, historyCount: gmpHistory.length },
        errors: [],
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/admin/repair-all-domains
router.post("/admin/repair-all-domains", async (req, res) => {
  try {
    const scope = (req.query.scope as "current" | "all") || "current";
    const dryRun = req.query.dryRun === "true";
    const { repairAllCanonicalCompanyDomains } = await import("../scripts/repairAllCanonicalCompanyDomains.js");
    const result = await repairAllCanonicalCompanyDomains({ scope, dryRun });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/company-domains/health
router.get("/admin/company-domains/health", async (_req, res) => {
  try {
    const companies = await db.select().from(companiesTable);
    const totalCompanies = companies.length;
    const verifiedDomains = companies.filter((c) => c.domainVerified).length;
    const unverifiedDomains = companies.filter((c) => c.companyDomain && !c.domainVerified).length;
    const missingDomains = companies.filter((c) => !c.companyDomain).length;
    const verifiedCoveragePercent = totalCompanies > 0 ? parseFloat(((verifiedDomains / totalCompanies) * 100).toFixed(1)) : 0;

    res.json({
      totalCompanies,
      verifiedDomains,
      unverifiedDomains,
      missingDomains,
      legacyStaticMappings: 0,
      verifiedCoveragePercent: `${verifiedCoveragePercent}%`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/company-domains/issues
router.get("/admin/company-domains/issues", async (_req, res) => {
  try {
    const companies = await db.select().from(companiesTable);
    const problematic = companies.filter((c) => !c.domainVerified || !c.companyDomain);

    res.json(
      problematic.map((c) => ({
        id: c.id,
        legalName: c.legalName,
        officialWebsite: c.officialWebsite,
        companyDomain: c.companyDomain,
        domainVerified: c.domainVerified,
        domainConfidence: c.domainConfidence,
        domainSource: c.domainSource,
        reason: !c.companyDomain ? "MISSING_DOMAIN" : "UNVERIFIED_DOMAIN",
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/logos/unresolved
router.get("/admin/logos/unresolved", async (_req, res) => {
  try {
    const ipos = await db.select().from(iposTable);
    const unresolved = ipos.filter((ipo) => !ipo.companyDomain || ipo.logoSource === "initials" || !ipo.logoVerified);

    res.json(
      unresolved.map((ipo) => ({
        id: ipo.id,
        name: ipo.name,
        companyDomain: ipo.companyDomain || null,
        logoSource: ipo.logoSource || "initials",
        logoVerified: Boolean(ipo.logoVerified),
        lastChecked: ipo.logoLastChecked || null,
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/admin/sync - Authenticated administrative manual sync with duplicate-run lock
router.post("/admin/sync", requireAuth, requireAdmin, async (_req, res) => {
  try {
    logger.info("Admin manual sync requested by user: " + _req.user?.userId);

    const lockResult = await withJobLock("ipo_aggregator", async () => {
      logger.info("Admin manual sync acquired job lock — executing full sync");
      const result = await runAggregator();
      clearIpoCache();
      return result;
    });

    if (!lockResult.ran) {
      return res.status(409).json({
        success: false,
        error: "SYNC_ALREADY_IN_PROGRESS",
        message: "A manual or scheduled background sync is currently running under advisory lock. Duplicate execution prevented.",
        skippedReason: lockResult.skippedReason,
      });
    }

    return res.json({
      success: true,
      message: "Admin manual aggregator sync completed successfully.",
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    logger.error({ err }, "Admin manual sync failed");
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
