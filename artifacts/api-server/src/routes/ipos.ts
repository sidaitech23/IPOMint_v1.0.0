import { Router } from "express";
import { eq, desc, and, sql, inArray } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, listingsTable, syncLogsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, ipoFinancialsTable, ipoDocumentsTable, ipoReservationsTable, companiesTable, companyLogosTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { runAggregator, getSyncStatus, getProviderHealth, getRegistrarForIpo } from "../collectors/ipoAggregator";
import { parseIpoDate, formatIpoDate, hasInvalidIssueDates, computeLiveStatus, getDetailedIpoStatus, getBiddingSessionInfo, isOpenForApplication } from "../lib/ipoDateUtils";
import { load } from "cheerio";
import { resolveIpoLogo } from "../services/logo/LogoResolver";
import { normalizeDomain, validateDomain, getCompanyInitials } from "../services/logo/domainUtils";
import { backfillLogos, fetchLogoForCompany } from "../collectors/logoCollector";
import { getRhpDetailsForIpo } from "../collectors/rhpCollector";
import { getNews } from "../services/newsService";

const router = Router();

// ─── Types ────────────────────────────────────────────────────────────────────

import { ipoAliasService } from "../services/ipoAliasService";
import { quoteRefreshQueue, QuoteData, isIndianMarketOpen } from "../services/QuoteRefreshQueue";

export type YFPrice = QuoteData;

// ─── Canonical IPO Aliasing (Non-destructive deduplication) ───────────────────
export const CANONICAL_IPO_ALIASES: Record<string, string> = ipoAliasService.getActiveDictionary();

export function resolveCanonicalIpoId(idOrSymbol: string): string {
  return ipoAliasService.resolveCanonicalIpoId(idOrSymbol);
}

export function getRelatedIpoIds(idOrSymbol: string): string[] {
  return ipoAliasService.getRelatedIpoIds(idOrSymbol);
}

/**
 * Resolves verified exchange symbol for secondary market quotes on Yahoo Finance.
 * Connects ONLY to verified exchange symbols from listed NSE/BSE records.
 * NEVER guesses or fabricates tickers from company names.
 * NEVER defaults to NSE when exchange is missing or unknown.
 */
export function getVerifiedYahooSymbol(row: {
  id: string;
  symbol?: string | null;
  exchange?: string | null;
  status?: string | null;
  listingPrice?: number | null;
}): string | null {
  if (!row.symbol) return null;
  const sym = row.symbol.trim().toUpperCase();

  // Validate ticker pattern: must be a legitimate exchange ticker (2-15 alphanumeric/hyphen/ampersand)
  const TICKER_REGEX = /^[A-Z0-9&-]{2,15}$/;
  if (!TICKER_REGEX.test(sym)) {
    return null;
  }

  // Reject placeholder strings
  const PLACEHOLDERS = new Set(["TBA", "NA", "N/A", "NONE", "NULL", "TBD", "-", "--"]);
  if (PLACEHOLDERS.has(sym)) {
    return null;
  }

  // Only listed companies trade on secondary markets
  const isListed = (row.status || "").trim().toLowerCase() === "listed";
  if (!isListed) return null;

  // Strict exchange identity: exchange must be explicitly provided and recognized
  if (!row.exchange) return null;
  const ex = row.exchange.trim().toUpperCase();
  if (ex === "NSE") {
    return `${sym}.NS`;
  }
  if (ex === "BSE") {
    return `${sym}.BO`;
  }

  // Unrecognized exchange: return null (do not guess or default to NSE)
  return null;
}

export async function fetchYahooPrice(symbol: string): Promise<YFPrice | null> {
  return quoteRefreshQueue.fetchQuote(symbol);
}

/**
 * Returns cached prices synchronously with freshness verification.
 * Attaches explicit observation timestamp and dynamically computes isStale.
 */
function getCachedPrices(rows: IpoRow[]): Map<string, YFPrice> {
  const map = new Map<string, YFPrice>();
  for (const row of rows) {
    const sym = getVerifiedYahooSymbol(row);
    if (!sym) continue;
    const quote = quoteRefreshQueue.getCachedQuote(sym);
    if (quote) {
      map.set(row.id, quote);
    }
  }
  return map;
}

/**
 * Background refresh: enqueues verified listed exchange tickers for bounded-concurrency refresh.
 * Failing symbols undergo exponential backoff and never starve subsequent symbols.
 */
function triggerBackgroundPriceRefresh(rows: IpoRow[]): void {
  const symbols: string[] = [];
  for (const row of rows) {
    const sym = getVerifiedYahooSymbol(row);
    if (sym) {
      symbols.push(sym);
    }
  }
  if (symbols.length > 0) {
    quoteRefreshQueue.enqueueRefresh(symbols);
  }
}

// ─── Cache Invalidation ───────────────────────────────────────────────────────

export function clearIpoCache(): void {
  ipoCache = null;
  logger.info("IPO cache cleared");
}

// ─── IPO Data from DB ─────────────────────────────────────────────────────────

interface IpoRow {
  id: string;
  name: string;
  symbol: string | null;
  type: string;
  exchange: string;
  priceBand: string | null;
  lotSize: number | null;
  issueSize: string | null;
  openDate: string | null;
  closeDate: string | null;
  allotmentDate: string | null;
  listingDate: string | null;
  status: string;
  logoColor: string | null;
  logoInitial: string | null;
  industry: string | null;
  rating: number | null;
  storedGmp: number | null;
  storedGmpPercent: number | null;
  registrar?: string | null;
  updatedAt: Date | null;
  subscriptionUpdatedAt: Date | null;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  total: number | null;
  listingPrice: number | null;
  closePrice: number | null;
  gainPercent: number | null;
  companyDomain?: string | null;
  ipoLogoUrl?: string | null;
  logoSource?: string | null;
  logoVerified?: boolean | null;
  logoLastChecked?: Date | null;
  mintScore: number | null;
  mintVerdict: string | null;
}

let ipoCache: { data: IpoRow[]; fetchedAt: number } | null = null;
const IPO_TTL = 60 * 1000;

async function fetchIposFromDb(forceRefresh = false): Promise<IpoRow[]> {
  if (!forceRefresh && ipoCache && Date.now() - ipoCache.fetchedAt < IPO_TTL) {
    logger.info("IPO cache hit");
    return ipoCache.data;
  }
  try {
    const rows = await db
      .select({
        id: iposTable.id,
        name: iposTable.name,
        symbol: iposTable.symbol,
        type: iposTable.type,
        exchange: iposTable.exchange,
        priceBand: iposTable.priceBand,
        lotSize: iposTable.lotSize,
        issueSize: iposTable.issueSize,
        openDate: iposTable.openDate,
        closeDate: iposTable.closeDate,
        allotmentDate: iposTable.allotmentDate,
        listingDate: iposTable.listingDate,
        companyId: iposTable.companyId,
        companyLegalName: companiesTable.legalName,
        companyBrandName: companiesTable.brandName,
        companyOfficialWebsite: companiesTable.officialWebsite,
        canonicalCompanyDomain: companiesTable.companyDomain,
        domainVerified: companiesTable.domainVerified,
        domainConfidence: companiesTable.domainConfidence,
        domainSource: companiesTable.domainSource,
        companyLogoUrl: companiesTable.logoUrl,
        companyLogoSource: companiesTable.logoSource,
        companyLogoVerified: companiesTable.domainVerified,
        companyLogoConfidence: companiesTable.logoConfidence,
        storedGmp: iposTable.gmp,
        storedGmpPercent: iposTable.gmpPercent,
        companyDomain: iposTable.companyDomain,
        ipoLogoUrl: iposTable.logoUrl,
        logoSource: iposTable.logoSource,
        logoVerified: iposTable.logoVerified,
        logoLastChecked: iposTable.logoLastChecked,
        mintScore: iposTable.mintScore,
        mintVerdict: iposTable.mintVerdict,
        updatedAt: iposTable.updatedAt,
        subscriptionUpdatedAt: subscriptionsTable.updatedAt,
        retail: subscriptionsTable.retail,
        qib: subscriptionsTable.qib,
        nii: subscriptionsTable.nii,
        total: subscriptionsTable.total,
        listingPrice: listingsTable.listingPrice,
        closePrice: listingsTable.closePrice,
        gainPercent: listingsTable.gainPercent,
      })
      .from(iposTable)
      .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
      .leftJoin(listingsTable, eq(iposTable.id, listingsTable.ipoId))
      .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id));

    const reservations = await db
      .select()
      .from(ipoReservationsTable)
      .where(and(eq(ipoReservationsTable.category, "retail"), eq(ipoReservationsTable.verified, true)));

    const resvMap = new Map<string, number>();
    for (const r of reservations) {
      if (r.reservationPercent != null) {
        resvMap.set(r.ipoId, Number(r.reservationPercent));
      }
    }

    const uniqueRows = (rows as any[]).map((row) => {
      row.retailReservationPercent = resvMap.get(row.id) ?? null;
      return row;
    });

    const displayRows = uniqueRows.filter((row) => !ipoAliasService.isAlias(row.id));

    ipoCache = { data: displayRows, fetchedAt: Date.now() };
    logger.info({ count: displayRows.length, forced: forceRefresh }, "IPO data loaded from DB");
    return displayRows;
  } catch (err) {
    logger.error({ err }, "DB read failed for IPOs");
    return ipoCache?.data ?? [];
  }
}

function cleanPlaceholder(val: string | null | undefined): string | null {
  if (!val) return null;
  const s = val.trim();
  if (
    s.includes("[.]") ||
    s.includes("[ . ]") ||
    s === "-" ||
    s === "—" ||
    /^n\/?a$/i.test(s) ||
    /^tba(\s*[-–]\s*tba)?$/i.test(s) ||
    /^₹?0(\.00)?(\s*[-–]\s*₹?0(\.00)?)?$/i.test(s) ||
    s.toLowerCase() === "not yet announced"
  ) {
    return null;
  }
  return s.replace(/\.00(?=[^\d]|$)/g, "");
}

export function mapRowToIpo(row: IpoRow & any, livePrice: YFPrice | null) {
  const category = row.type?.toLowerCase() === "sme" ? "sme" : "mainboard";

  const gmp = row.storedGmp != null ? Number(row.storedGmp) : null;
  const gmpPercent = row.storedGmpPercent != null ? Number(row.storedGmpPercent) : null;

  let lotSize = row.lotSize;
  if (lotSize == null) {
    try {
      const rhp = getRhpDetailsForIpo(row.id, row.name, row.priceBand ?? "", null, row.issueSize ?? "", getRegistrarForIpo(row.name));
      if (rhp && rhp.lotSizeDetails && rhp.lotSizeDetails.retailMin) {
        lotSize = rhp.lotSizeDetails.retailMin.shares;
      }
    } catch (e) {
      // Ignore
    }
  }

  // Canonical Domain from companies table
  const isDomainVerified = row.domainVerified === true && (row.domainConfidence ?? 0) >= 80;
  const canonicalDomain = isDomainVerified && (row.canonicalCompanyDomain || row.companyDomain)
    ? normalizeDomain(row.canonicalCompanyDomain || row.companyDomain)
    : null;

  const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN;
  
  // Logo selection logic: ONLY display logo if manual override OR company domain is verified
  let effectiveLogoUrl: string | null = null;
  let effectiveLogoSource = "initials";
  let effectiveLogoVerified = false;
  let effectiveLogoConfidence = 0;

  const isManualOverride = row.manualLogoLocked === true || row.logoSource === "manual";
  const storedLogo = row.companyLogoUrl || row.ipoLogoUrl;
  const isStoredLogoVerified =
    row.companyLogoVerified === "verified" ||
    row.companyLogoVerified === true ||
    row.logoVerified === true;

  if (isManualOverride && (storedLogo || row.manualLogoUrl)) {
    effectiveLogoUrl = row.manualLogoUrl || storedLogo;
    effectiveLogoSource = "manual";
    effectiveLogoVerified = true;
    effectiveLogoConfidence = 100;
  } else if (isDomainVerified && canonicalDomain) {
    if (storedLogo && isStoredLogoVerified) {
      effectiveLogoUrl = storedLogo;
      effectiveLogoSource = row.companyLogoSource || row.logoSource || "company_logos";
      effectiveLogoVerified = true;
      effectiveLogoConfidence = row.companyLogoConfidence || row.logoConfidence || 90;
    } else if (publishableKey) {
      const rawLdUrl = `https://img.logo.dev/${canonicalDomain}`;
      effectiveLogoUrl = `${rawLdUrl}?token=${publishableKey}`;
      effectiveLogoSource = "logo_dev";
      effectiveLogoVerified = true;
      effectiveLogoConfidence = row.domainConfidence || 90;
    }
  } else if (storedLogo && isStoredLogoVerified && (row.companyLogoConfidence ?? row.logoConfidence ?? 0) >= 80) {
    effectiveLogoUrl = storedLogo;
    effectiveLogoSource = row.companyLogoSource || row.logoSource || "company_logos";
    effectiveLogoVerified = true;
    effectiveLogoConfidence = row.companyLogoConfidence || row.logoConfidence || 90;
  } else {
    // Strict Gate: Never show automated logo for unverified domain; fallback to 2-letter initials
    effectiveLogoUrl = null;
    effectiveLogoSource = "initials";
    effectiveLogoVerified = false;
    effectiveLogoConfidence = 0;
  }

  // Provider attribution is separate from official issuer/domain verification.
  if (!effectiveLogoUrl && row.logoSource === "ipowatch" &&
      row.ipoLogoUrl?.startsWith("/api/logo/files/ipowatch-")) {
    effectiveLogoUrl = row.ipoLogoUrl;
    effectiveLogoSource = "ipowatch";
    effectiveLogoVerified = false;
    effectiveLogoConfidence = 0;
  }

  const cleanedPriceBand = cleanPlaceholder(row.priceBand);
  const cleanedIssueSize = cleanPlaceholder(row.issueSize);

  const isListingConfirmed = (row.listingPrice != null) || (row.status === "listed");
  const detailedStatusInfo = getDetailedIpoStatus(
    row.openDate,
    row.closeDate,
    row.allotmentDate,
    row.listingDate,
    row.status,
    isListingConfirmed
  );

  return {
    id: row.id,
    name: row.name,
    ticker: row.symbol ?? row.id.toUpperCase().slice(0, 8),
    symbol: row.symbol ?? row.id.toUpperCase().slice(0, 8),
    type: row.type ?? "Mainboard",
    exchange: row.exchange ?? "NSE",
    company: {
      id: row.companyId || `comp-${row.id.replace(/^sme-/, "")}`,
      legalName: row.companyLegalName || row.name,
      brandName: row.companyBrandName || null,
      officialWebsite: row.companyOfficialWebsite || (canonicalDomain ? `https://${canonicalDomain}` : null),
      domain: canonicalDomain,
      domainVerified: isDomainVerified,
      domainConfidence: isDomainVerified ? (row.domainConfidence || 90) : 0,
      domainSource: isDomainVerified ? (row.domainSource || "RHP") : "UNVERIFIED"
    },
    logoInitial: getCompanyInitials(row.name),
    logoUrl: effectiveLogoUrl,
    logo: {
      url: effectiveLogoUrl,
      source: effectiveLogoSource,
      verified: effectiveLogoVerified,
      confidence: effectiveLogoConfidence,
      fallback: getCompanyInitials(row.name),
    },
    priceRange: cleanedPriceBand ?? "NA",
    priceBand: cleanedPriceBand ?? "NA",
    lotSize,
    issueSize: cleanedIssueSize ?? "Not yet announced",
    openDate: formatIpoDate(parseIpoDate(row.openDate)),
    closeDate: formatIpoDate(parseIpoDate(row.closeDate)),
    allotmentDate: formatIpoDate(parseIpoDate(row.allotmentDate)),
    listingDate: formatIpoDate(parseIpoDate(row.listingDate)),
    status: detailedStatusInfo.status,
    detailedStatus: detailedStatusInfo.detailedStatus,
    applicationOpen: detailedStatusInfo.applicationOpen,
    biddingSession: detailedStatusInfo.biddingSession,
    isListingConfirmed,
    category,

    // Standardized GMP: Numeric fields per OpenAPI contract (type: number) + rich gmpData
    gmp: gmp != null ? Number(gmp) : 0,
    gmpPercent: gmpPercent != null ? Number(gmpPercent) : 0,
    gmpValue: gmp != null ? Number(gmp) : null,
    gmpData: gmp != null ? {
      value: Number(gmp),
      percent: gmpPercent != null ? Number(gmpPercent) : null,
      // A subscription/row update is not a GMP observation timestamp.
      updatedAt: null,
      label: "Unofficial Market Indicator",
    } : null,

    // Standardized Subscription Object & Flat Fallbacks
    subscription: (row.total != null || row.retail != null || row.qib != null || row.nii != null) ? {
      retail: row.retail != null ? Number(row.retail) : null,
      qib: row.qib != null ? Number(row.qib) : null,
      nii: row.nii != null ? Number(row.nii) : null,
      bNii: (row as any).bNii != null ? Number((row as any).bNii) : null,
      sNii: (row as any).sNii != null ? Number((row as any).sNii) : null,
      employee: row.employee != null ? Number(row.employee) : null,
      total: row.total != null ? Number(row.total) : null,
      source: (row as any).subscriptionSource || "Official Exchange / Aggregator",
      isFinal: (row as any).isFinal ?? false,
      // A subscription/row update is not a GMP observation timestamp.
      updatedAt: null,
    } : null,
    subscriptionTimes: row.total != null ? Number(row.total) : null,
    subscriptionData: {
      retail: row.retail != null ? Number(row.retail) : null,
      qib: row.qib != null ? Number(row.qib) : null,
      nii: row.nii != null ? Number(row.nii) : null,
      bNii: (row as any).bNii != null ? Number((row as any).bNii) : null,
      sNii: (row as any).sNii != null ? Number((row as any).sNii) : null,
      total: row.total != null ? Number(row.total) : null,
    },

    registrar: getRegistrarForIpo(row.name),
    retailReservationPercent: (row as any).retailReservationPercent ?? null,
    reservation: {
      retailPercent: (row as any).retailReservationPercent ?? null,
      qibPercent: null,
      niiPercent: null,
    },
    industry: row.industry ?? "—",
    rating: row.rating ?? 3,
    mintScore: row.mintScore ?? 50,
    mintVerdict: row.mintVerdict ?? "Neutral",
    lastUpdated: (row.subscriptionUpdatedAt ?? row.updatedAt)?.toISOString() ?? new Date().toISOString(),
    livePrice: livePrice?.price ?? null,
    priceChange: livePrice?.change ?? null,
    priceChangePercent: livePrice?.changePercent ?? null,
    priceAsOf: livePrice?.asOf ?? null,
    priceIsStale: livePrice?.isStale ?? false,
    listingPrice: (isListingConfirmed && row.listingPrice != null && Number(row.listingPrice) > 0) ? Number(row.listingPrice) : null,
    listing: (isListingConfirmed && row.listingPrice != null && Number(row.listingPrice) > 0) ? {
      listingPrice: Number(row.listingPrice),
      listingDate: row.listingDate ?? null,
      exchange: row.exchange ?? null,
      symbol: row.symbol ?? null,
      source: (row as any).listingSource || "NSE/BSE Official Listing",
    } : null,
    quote: livePrice && typeof livePrice.price === "number" && Number.isFinite(livePrice.price) && livePrice.price > 0 ? {
      price: livePrice.price,
      change: livePrice.change,
      changePercent: livePrice.changePercent,
      asOf: livePrice.asOf,
      isStale: livePrice.isStale,
      previousClose: livePrice.previousClose ?? null,
      exchange: row.exchange ?? null,
      source: "Yahoo Finance",
    } : null,
  };
}

// ─── Buyback Routes (kept in-memory, NSE/BSE data not accessible server-side) ─

const BUYBACKS = [
  { id:"tcs-bb", name:"TCS Ltd", logoColor:"#0EA5E9", logoInitial:"T", offerPrice:4500, baseMarketPrice:4190, premium:310, premiumPercent:7.4, recordDate:"Jun 10, 2026", openDate:"Jun 13, 2026", closeDate:"Jun 26, 2026", issueSize:"₹17,000 Cr", status:"open" as const, industry:"IT Services" },
  { id:"infosys-bb", name:"Infosys Ltd", logoColor:"#1E3A8A", logoInitial:"I", offerPrice:1850, baseMarketPrice:1720, premium:130, premiumPercent:7.6, recordDate:"Jun 20, 2026", openDate:"Jun 25, 2026", closeDate:"Jul 8, 2026", issueSize:"₹9,300 Cr", status:"upcoming" as const, industry:"IT Services" },
  { id:"hcl-bb", name:"HCL Technologies", logoColor:"#DC2626", logoInitial:"H", offerPrice:1950, baseMarketPrice:1820, premium:130, premiumPercent:7.1, recordDate:"Jul 1, 2026", openDate:"Jul 5, 2026", closeDate:"Jul 18, 2026", issueSize:"₹4,900 Cr", status:"upcoming" as const, industry:"IT Services" },
  { id:"wipro-bb", name:"Wipro Ltd", logoColor:"#7C3AED", logoInitial:"W", offerPrice:550, baseMarketPrice:510, premium:40, premiumPercent:7.8, recordDate:"May 20, 2026", openDate:"May 24, 2026", closeDate:"Jun 5, 2026", issueSize:"₹2,500 Cr", status:"closed" as const, industry:"IT Services" },
  { id:"ltim-bb", name:"LTIMindtree", logoColor:"#0F766E", logoInitial:"L", offerPrice:6200, baseMarketPrice:5800, premium:400, premiumPercent:6.9, recordDate:"Jul 10, 2026", openDate:"Jul 15, 2026", closeDate:"Jul 28, 2026", issueSize:"₹3,800 Cr", status:"upcoming" as const, industry:"IT Services" },
];

const BUYBACK_SYMBOLS: Record<string, string> = {
  "tcs-bb": "TCS.NS",
  "infosys-bb": "INFY.NS",
  "hcl-bb": "HCLTECH.NS",
  "wipro-bb": "WIPRO.NS",
  "ltim-bb": "LTIM.NS",
};

const bbPriceCache = new Map<string, { data: YFPrice; fetchedAt: number }>();

const BB_PRICE_TTL = 5 * 60 * 1000;

async function fetchBbPrice(symbol: string): Promise<YFPrice | null> {
  const cached = bbPriceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < BB_PRICE_TTL) return cached.data;
  return fetchYahooPrice(symbol).then((p) => {
    if (p) bbPriceCache.set(symbol, { data: p, fetchedAt: Date.now() });
    return p;
  });
}

// ─── Route Handlers ───────────────────────────────────────────────────────────

router.get("/", async (req, res) => {
  const { status, category, refresh, type: typeFilter } = req.query as Record<string, string>;
  
  // Whitelist / validate query params to prevent SQL injection or malicious query parameters
  if (status && !["upcoming", "live", "open", "closed", "listed"].includes(status.toLowerCase())) {
    return res.status(400).json({ error: "Invalid status query parameter" });
  }
  if (category && !["mainboard", "sme"].includes(category.toLowerCase())) {
    return res.status(400).json({ error: "Invalid category query parameter" });
  }
  if (typeFilter && !["mainboard", "sme"].includes(typeFilter.toLowerCase())) {
    return res.status(400).json({ error: "Invalid type query parameter" });
  }

  const forceRefresh = refresh === "true";

  // Public GET /api/ipos NEVER invokes external collectors or awaits external scraping.
  // When refresh=true is requested, it simply invalidates the in-memory cache and re-reads persisted DB data.
  if (forceRefresh) {
    clearIpoCache();
  }

  const rows = await fetchIposFromDb(forceRefresh);
  const prices = getCachedPrices(rows);

  // Trigger non-blocking background refresh for verified listed exchange tickers
  triggerBackgroundPriceRefresh(rows);

  const invalidRows = rows.filter(hasInvalidIssueDates);
  if (invalidRows.length) logger.warn({ ids: invalidRows.map(r => r.id) }, "Invalid issue schedules withheld from public lists; source reconciliation required");
  let result = rows.filter(row => !hasInvalidIssueDates(row)).map((row) => mapRowToIpo(row, prices.get(row.id) ?? null));
  if (status) {
    const normalised = status === "open" ? "live" : status;
    result = result.filter((i) => i.status === normalised);
  }
  if (category) {
    const cat = category.toLowerCase();
    result = result.filter((i) => i.category === cat);
  }
  if (typeFilter) result = result.filter((i) =>
    (i as { type?: string }).type?.toLowerCase() === typeFilter.toLowerCase()
  );

  logger.info({ total: result.length, forced: forceRefresh, typeFilter: typeFilter ?? "all" }, "GET /api/ipos: response sent");
  return res.json(result);
});

// ─── Health / Provider Status ─────────────────────────────────────────────────
// MUST be registered before /ipos/:id to avoid being swallowed by the param route

router.get("/debug", async (_req, res) => {
  try {
    const rows = await fetchIposFromDb(true);
    const summary = rows.map(r => ({
      id:            r.id,
      name:          r.name,
      type:          r.type,
      openDate:      r.openDate,
      closeDate:     r.closeDate,
      allotmentDate: r.allotmentDate,
      listingDate:   r.listingDate,
      status:        computeLiveStatus(r.openDate, r.closeDate, r.listingDate, r.status, r.listingPrice != null),
      priceBand:     cleanPlaceholder(r.priceBand) ?? "Not yet announced",
      lotSize:       r.lotSize,
      issueSize:     cleanPlaceholder(r.issueSize) ?? "Not yet announced",
      companyDomain: r.companyDomain,
      logoSource:    r.logoSource,
      logoVerified:  r.logoVerified,
      logoLastChecked: r.logoLastChecked,
      gmp:           r.storedGmp,
      retail:        r.retail,
      qib:           r.qib,
      nii:           r.nii,
      total:         r.total,
    }));
    const byStatus = {
      upcoming: summary.filter(r => r.status === "upcoming").length,
      live:     summary.filter(r => r.status === "live").length,
      closed:   summary.filter(r => r.status === "closed").length,
      listed:   summary.filter(r => r.status === "listed").length,
    };
    const byType = {
      mainboard: summary.filter(r => r.type?.toLowerCase() === "mainboard").length,
      sme:       summary.filter(r => r.type?.toLowerCase() === "sme").length,
    };

    let lastSyncResults: any[] = [];
    let dbConnectionOk = true;
    let dbError: any = null;
    try {
      lastSyncResults = await db
        .select()
        .from(syncLogsTable)
        .orderBy(desc(syncLogsTable.timestamp))
        .limit(10);
    } catch (e: any) {
      logger.error({ err: e }, "Failed to fetch sync logs for debug endpoint");
      dbConnectionOk = false;
      dbError = {
        message: e.message,
        code: e.code,
        detail: e.detail,
        hint: e.hint,
      };
    }

    const lastSyncTime = lastSyncResults[0]?.timestamp ?? null;

    let mtime: string | null = null;
    let size: number | null = null;
    try {
      const fs = require("fs");
      const path = require("path");
      const fileP = path.resolve(process.cwd(), "dist/index.mjs");
      const stat = fs.statSync(fileP);
      mtime = stat.mtime.toISOString();
      size = stat.size;
    } catch (e: any) {
      mtime = `Error reading file stats: ${e.message}`;
    }

    return res.json({
      total: rows.length,
      byStatus,
      byType,
      env: {
        USE_MOCK_DATA: process.env.USE_MOCK_DATA,
        NODE_ENV: process.env.NODE_ENV,
        PORT: process.env.PORT,
        API_BASE_URL: process.env.API_BASE_URL,
      },
      bundle: {
        mtime,
        size,
      },
      dbConnectionOk,
      dbError,
      lastSyncTime,
      lastSyncResults,
      ipos: summary
    });
  } catch (err: any) {
    logger.error({ err }, "GET /ipos/debug: failed to query database");
    return res.status(500).json({ error: "Internal Server Error" });
  }
});

router.get(["/health", "/ipos/health"], async (_req, res) => {
  const sync      = getSyncStatus();
  const providers = getProviderHealth();
  const dbCount   = sync.dbCount;
  const anyOk     = providers.some((p) => p.status === "ok");

  let dbConnected = true;
  let dbLatencyMs = 0;
  try {
    const t0 = Date.now();
    await db.execute(sql`SELECT 1`);
    dbLatencyMs = Date.now() - t0;
  } catch {
    dbConnected = false;
  }

  // Pipeline freshness checks
  let latestGmpAt: string | null = null;
  let totalGmpRows = 0;
  try {
    const [latestGmp] = await db
      .select({ recordedAt: ipoGmpHistoryTable.recordedAt, count: sql<number>`count(*)::int` })
      .from(ipoGmpHistoryTable)
      .groupBy(ipoGmpHistoryTable.recordedAt)
      .orderBy(desc(ipoGmpHistoryTable.recordedAt))
      .limit(1);
    latestGmpAt = latestGmp?.recordedAt?.toISOString() ?? null;
    const [cnt] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoGmpHistoryTable);
    totalGmpRows = cnt?.count ?? 0;
  } catch {}

  let latestSubAt: string | null = null;
  let totalSubHistRows = 0;
  try {
    const [latestSub] = await db
      .select({ capturedAt: ipoSubscriptionHistoryTable.capturedAt })
      .from(ipoSubscriptionHistoryTable)
      .orderBy(desc(ipoSubscriptionHistoryTable.capturedAt))
      .limit(1);
    latestSubAt = latestSub?.capturedAt?.toISOString() ?? null;
    const [cnt] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoSubscriptionHistoryTable);
    totalSubHistRows = cnt?.count ?? 0;
  } catch {}

  let totalDocs = 0;
  let docCountsByType: Record<string, number> = {};
  try {
    const docTypes = await db
      .select({ type: ipoDocumentsTable.documentType, count: sql<number>`count(*)::int` })
      .from(ipoDocumentsTable)
      .groupBy(ipoDocumentsTable.documentType);
    for (const dt of docTypes) {
      docCountsByType[dt.type] = dt.count;
      totalDocs += dt.count;
    }
  } catch {}

  let totalCompanies = 0;
  let verifiedDomainsCount = 0;
  try {
    const [compCnt] = await db.select({ count: sql<number>`count(*)::int` }).from(companiesTable);
    const [verCnt] = await db.select({ count: sql<number>`count(*)::int` }).from(companiesTable).where(eq(companiesTable.domainVerified, true));
    totalCompanies = compCnt?.count ?? 0;
    verifiedDomainsCount = verCnt?.count ?? 0;
  } catch {}

  let overallStatus: string;
  if (!dbConnected) {
    overallStatus = "unavailable";
  } else if (anyOk) {
    overallStatus = "live";
  } else if (dbCount > 0) {
    overallStatus = "healthy";
  } else {
    overallStatus = "degraded";
  }

  return res.json({
    status:             overallStatus,
    dbIpoCount:         dbCount,
    dbCounts: {
      mainboard: sync.dbCountMainboard,
      sme:       sync.dbCountSme,
      total:     sync.dbCount,
    },
    database: {
      connected: dbConnected,
      latencyMs: dbLatencyMs,
    },
    pipelines: {
      gmpCollector: {
        status: totalGmpRows > 0 ? "healthy" : "no_data",
        recordsCount: totalGmpRows,
        lastRecordedAt: latestGmpAt,
      },
      subscriptionCollector: {
        status: totalSubHistRows > 0 ? "healthy" : "no_data",
        recordsCount: totalSubHistRows,
        lastCapturedAt: latestSubAt,
      },
      regulatoryDocuments: {
        status: totalDocs > 0 ? "healthy" : "no_data",
        totalDocuments: totalDocs,
        byType: docCountsByType,
      },
      logoPipeline: {
        status: verifiedDomainsCount > 0 ? "healthy" : "pending",
        totalCompanies,
        verifiedDomains: verifiedDomainsCount,
      },
      scheduler: {
        status: "active",
        concurrencyProtection: "PostgreSQL_Advisory_Lease",
      },
    },
    lastSync:           sync.lastRun?.toISOString() ?? null,
    providerUsed:       sync.lastProviderUsed ?? "none",
    allFailed:          sync.allProvidersFailed,
    finnhubConfigured:  sync.finnhubConfigured,
    action:             anyOk
      ? null
      : (sync.finnhubConfigured
          ? "All providers failed — DB retains last synced records"
          : "Set FINNHUB_TOKEN env var (free at https://finnhub.io) as a Finnhub fallback"),
    dataProviders:      providers.map((p) => ({
      name:        p.name,
      status:      p.status,
      lastAttempt: p.lastAttempt?.toISOString() ?? null,
      lastSuccess: p.lastSuccess?.toISOString() ?? null,
      lastError:   p.lastError,
      lastCount:   p.lastCount,
    })),
    providers:          providers.map((p) => ({
      name:        p.name,
      status:      p.status,
      lastAttempt: p.lastAttempt?.toISOString() ?? null,
      lastSuccess: p.lastSuccess?.toISOString() ?? null,
      lastError:   p.lastError,
      lastCount:   p.lastCount,
    })),
  });
});

router.get("/news", async (req, res) => {
  const start = Date.now();
  const { refresh } = req.query as Record<string, string>;
  const articles = await getNews(refresh === "true");
  logger.info({ count: articles.length, forced: refresh === "true", durationMs: Date.now() - start }, "GET /api/news response");
  return res.json(articles);
});

router.get("/buybacks", async (req, res) => {
  const { status, refresh } = req.query as Record<string, string>;
  if (refresh === "true") {
    bbPriceCache.clear();
    logger.info({ symbols: Object.values(BUYBACK_SYMBOLS).length }, "Buyback price caches cleared (forced refresh)");
  }
  const results = await Promise.allSettled(
    BUYBACKS.map(async (bb) => {
      const sym = BUYBACK_SYMBOLS[bb.id];
      const price = sym ? await fetchBbPrice(sym) : null;
      return {
        ...bb,
        marketPrice: price?.price ?? bb.baseMarketPrice,
        premium: bb.offerPrice - (price?.price ?? bb.baseMarketPrice),
        premiumPercent: Math.round(((bb.offerPrice - (price?.price ?? bb.baseMarketPrice)) / (price?.price ?? bb.baseMarketPrice)) * 1000) / 10,
        lastUpdated: new Date().toISOString(),
        priceChange: price?.change ?? null,
        priceChangePercent: price?.changePercent ?? null,
      };
    })
  );

  let list = results
    .filter((r): r is PromiseFulfilledResult<(typeof BUYBACKS[0]) & { marketPrice: number; premium: number; premiumPercent: number; lastUpdated: string; priceChange: number | null; priceChangePercent: number | null }> => r.status === "fulfilled")
    .map((r) => r.value);

  if (status) list = list.filter((b) => b.status === status);
  return res.json(list);
});

router.get("/backfill-logos", (_req, res) => {
  backfillLogos()
    .then((result) => {
      logger.info({ result }, "logoCollector: backfill completed successfully");
    })
    .catch((err) => {
      logger.error({ err }, "logoCollector: backfill failed in background");
    });

  return res.json({
    status: "started",
    message: "Logo backfill process started in the background. It will process missing logos asynchronously.",
  });
});

router.get("/backfill-logos-sync", async (req, res) => {
  const limit = parseInt(req.query.limit as string || "50", 10);
  const offset = parseInt(req.query.offset as string || "0", 10);
  const logs: string[] = [];
  
  try {
    const allIpos = await db.select().from(iposTable);
    const batch = allIpos.slice(offset, offset + limit);
    logs.push(`Processing batch of ${batch.length} IPOs (offset: ${offset}, total: ${allIpos.length})...`);
    
    let succeeded = 0;
    for (let i = 0; i < batch.length; i++) {
      const ipo = batch[i];
      const index = offset + i + 1;
      try {
        const result = await fetchLogoForCompany(ipo.id, ipo.name);
        await db.update(iposTable)
          .set({ 
            logoUrl: result.url, 
            logoSource: result.provider,
            logoVerified: result.verified,
            logoLastChecked: new Date()
          })
          .where(eq(iposTable.id, ipo.id));
        
        let msg = "";
        if (result.url) {
          succeeded++;
          msg = `[${index}/${allIpos.length}] ${ipo.name} -> logo found: ${result.url} (verified: ${result.verified})`;
        } else {
          msg = `[${index}/${allIpos.length}] ${ipo.name} -> no logo, using fallback initials`;
        }
        logs.push(msg);
        logger.info(msg);
      } catch (err: any) {
        const errMsg = `[${index}/${allIpos.length}] ${ipo.name} -> ERROR: ${err.message}`;
        logs.push(errMsg);
        logger.warn(errMsg);
      }
      await new Promise(r => setTimeout(r, 80));
    }
    
    return res.json({ status: "success", count: batch.length, succeeded, logs });
  } catch (err: any) {
    return res.status(500).json({ status: "error", error: err.message });
  }
});

router.get("/test-logo-fetch", async (_req, res) => {
  try {
    const name = "SBI Funds Management";
    const result = await fetchLogoForCompany("test-sbi-funds", name);
    return res.json({
      status: "success",
      company: name,
      result,
    });
  } catch (err: any) {
    return res.status(500).json({ status: "error", error: err.message });
  }
});





export interface AllotmentCheckResult {
  status: "allotted" | "not_allotted" | "pending" | "unsupported_registrar" | "lookup_blocked" | "error";
  allotted: boolean;
  sharesAllotted: number | null;
  registrar: string;
  portalUrl: string;
  msg: string;
  error?: string;
}

const REGISTRAR_PORTAL_URLS: Record<string, string> = {
  "kfintech": "https://ipostatus.kfintech.com",
  "link intime": "https://linkintime.co.in/Initial_Offer/public-issues.html",
  "bigshare": "https://ipo.bigshareonline.com/IPO_Status.html",
  "skyline": "https://www.skylinerta.com/ipo.php",
  "maashitla": "https://maashitla.com/allotment-status/public-issues",
  "cameo": "https://ipo.cameoindia.com",
  "purva": "https://www.purvashare.com/queries/",
};

export function getRegistrarPortalUrl(registrar: string): string {
  const norm = (registrar || "").toLowerCase();
  for (const [key, url] of Object.entries(REGISTRAR_PORTAL_URLS)) {
    if (norm.includes(key)) return url;
  }
  return "https://www.chittorgarh.com/ipo/ipo_dashboard.asp";
}

async function checkKfintechAllotment(ipoName: string, identifier: string): Promise<AllotmentCheckResult> {
  const portalUrl = REGISTRAR_PORTAL_URLS["kfintech"];
  try {
    const url = "https://ris.kfintech.com/ipostatus/ipos.aspx";
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      body: new URLSearchParams({
        "txtPan": identifier,
        "ddlIpo": ipoName,
        "btnSearch": "Submit",
      }).toString(),
      signal: AbortSignal.timeout(5000),
    });
    
    if (!response.ok) throw new Error(`KFintech HTTP ${response.status}`);
    const html = await response.text();
    const $ = load(html);
    
    let shares = 0;
    let found = false;
    
    $("td, span, th").each((_i, el) => {
      const txt = $(el).text().trim().toLowerCase();
      if (txt.includes("shares allotted") || txt.includes("allotment quantity")) {
        const val = $(el).next().text().trim();
        shares = parseInt(val, 10) || 0;
        found = true;
      }
    });

    if (found) {
      const allotted = shares > 0;
      return {
        status: allotted ? "allotted" : "not_allotted",
        allotted,
        sharesAllotted: shares,
        registrar: "KFintech",
        portalUrl,
        msg: allotted 
          ? `Congratulations! You have been allotted ${shares} shares of ${ipoName} according to KFintech.`
          : `No shares allotted for the supplied credentials. Better luck next time!`
      };
    }

    if (html.toLowerCase().includes("not yet finalized") || html.toLowerCase().includes("under process")) {
      return {
        status: "pending",
        allotted: false,
        sharesAllotted: null,
        registrar: "KFintech",
        portalUrl,
        msg: "Allotment status for this issue is pending and has not yet been declared by KFintech."
      };
    }

    // Unparsed response / anti-bot challenge
    return {
      status: "lookup_blocked",
      allotted: false,
      sharesAllotted: null,
      registrar: "KFintech",
      portalUrl,
      error: "REGISTRAR_BLOCKED",
      msg: "KFintech query could not be completed automatically (CAPTCHA/bot verification required). Please check directly on the portal."
    };
  } catch (err: any) {
    return {
      status: "lookup_blocked",
      allotted: false,
      sharesAllotted: null,
      registrar: "KFintech",
      portalUrl,
      error: err.message,
      msg: "Unable to connect to KFintech server. Please check your allotment directly on the registrar portal."
    };
  }
}

async function checkLinkIntimeAllotment(ipoName: string, identifier: string): Promise<AllotmentCheckResult> {
  const portalUrl = REGISTRAR_PORTAL_URLS["link intime"];
  try {
    const url = "https://linkintime.co.in/Initial_Offer/ShowAllotment.aspx";
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      body: new URLSearchParams({
        "client_id": ipoName,
        "PAN": identifier,
        "key_word": "PAN",
      }).toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) throw new Error(`Link Intime HTTP ${response.status}`);
    const html = await response.text();
    const $ = load(html);

    let shares = 0;
    let found = false;

    $("table tr").each((_i, row) => {
      const text = $(row).text().trim().toLowerCase();
      if (text.includes(identifier.toLowerCase()) || text.includes("allotted")) {
        const cells = $(row).find("td");
        if (cells.length >= 4) {
          const allottedVal = $(cells[3]).text().trim();
          shares = parseInt(allottedVal, 10) || 0;
          found = true;
        }
      }
    });

    if (found) {
      const allotted = shares > 0;
      return {
        status: allotted ? "allotted" : "not_allotted",
        allotted,
        sharesAllotted: shares,
        registrar: "Link Intime",
        portalUrl,
        msg: allotted 
          ? `Congratulations! You have been allotted ${shares} shares according to Link Intime.`
          : `No shares allotted for the supplied credentials. Better luck next time!`
      };
    }

    return {
      status: "lookup_blocked",
      allotted: false,
      sharesAllotted: null,
      registrar: "Link Intime",
      portalUrl,
      error: "REGISTRAR_BLOCKED",
      msg: "Link Intime portal requires browser verification. Please check your allotment directly on their portal."
    };
  } catch (err: any) {
    return {
      status: "lookup_blocked",
      allotted: false,
      sharesAllotted: null,
      registrar: "Link Intime",
      portalUrl,
      error: err.message,
      msg: "Link Intime portal query failed. Please verify directly on the Link Intime website."
    };
  }
}

async function checkBigshareAllotment(ipoName: string, identifier: string): Promise<AllotmentCheckResult> {
  const portalUrl = REGISTRAR_PORTAL_URLS["bigshare"];
  try {
    const url = "https://ipo.bigshareonline.com/IPO_Status.aspx";
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      body: new URLSearchParams({
        "Company": ipoName,
        "SelectionType": "PAN",
        "Text": identifier,
      }).toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) throw new Error(`Bigshare HTTP ${response.status}`);
    const html = await response.text();
    const $ = load(html);

    let shares = 0;
    let found = false;

    $("table td, table span").each((_i, el) => {
      const txt = $(el).text().trim().toLowerCase();
      if (txt.includes("allocated") || txt.includes("allotment qty")) {
        const val = $(el).next().text().trim();
        shares = parseInt(val, 10) || 0;
        found = true;
      }
    });

    if (found) {
      const allotted = shares > 0;
      return {
        status: allotted ? "allotted" : "not_allotted",
        allotted,
        sharesAllotted: shares,
        registrar: "Bigshare",
        portalUrl,
        msg: allotted 
          ? `Congratulations! You have been allotted ${shares} shares according to Bigshare.`
          : `No shares allotted for the supplied credentials. Better luck next time!`
      };
    }

    return {
      status: "lookup_blocked",
      allotted: false,
      sharesAllotted: null,
      registrar: "Bigshare",
      portalUrl,
      error: "REGISTRAR_BLOCKED",
      msg: "Bigshare portal requires direct interactive lookup. Please visit the Bigshare portal directly."
    };
  } catch (err: any) {
    return {
      status: "lookup_blocked",
      allotted: false,
      sharesAllotted: null,
      registrar: "Bigshare",
      portalUrl,
      error: err.message,
      msg: "Bigshare server query failed. Please verify directly on the Bigshare portal."
    };
  }
}

async function checkAllotmentStatus(
  ipoId: string,
  ipoName: string,
  registrar: string,
  pan?: string,
  applicationNumber?: string
): Promise<AllotmentCheckResult> {
  const identifier = pan || applicationNumber || "";
  const portalUrl = getRegistrarPortalUrl(registrar);

  if (!identifier) {
    return {
      status: "error",
      allotted: false,
      sharesAllotted: null,
      registrar,
      portalUrl,
      msg: "Please provide PAN or Application Number to check allotment status."
    };
  }

  const normRegistrar = (registrar || "").toLowerCase();
  if (!registrar || normRegistrar === "tba" || normRegistrar === "—") {
    return {
      status: "unsupported_registrar",
      allotted: false,
      sharesAllotted: null,
      registrar: registrar || "TBA",
      portalUrl,
      msg: "The registrar for this IPO has not been officially announced yet."
    };
  }

  try {
    if (normRegistrar.includes("kfin")) {
      return await checkKfintechAllotment(ipoName, identifier);
    } else if (normRegistrar.includes("intime")) {
      return await checkLinkIntimeAllotment(ipoName, identifier);
    } else if (normRegistrar.includes("bigshare")) {
      return await checkBigshareAllotment(ipoName, identifier);
    }
  } catch (err: any) {
    logger.warn({ err, ipoName, registrar }, "Registrar lookup failed.");
  }

  return {
    status: "unsupported_registrar",
    allotted: false,
    sharesAllotted: null,
    registrar,
    portalUrl,
    msg: `Direct automated lookup is not supported for ${registrar}. Please check your allotment on their official portal.`
  };
}

async function findIpoByIdOrSymbol(idOrSymbol: string) {
  if (!idOrSymbol) return null;
  const canonical = resolveCanonicalIpoId(idOrSymbol);
  const rows = await fetchIposFromDb();
  const needle = canonical.trim().toLowerCase();
  const rawNeedle = idOrSymbol.trim().toLowerCase();
  return (
    rows.find(
      (r) =>
        r.id.toLowerCase() === needle ||
        r.id.toLowerCase() === rawNeedle ||
        (r.symbol && r.symbol.toLowerCase() === needle)
    ) ?? null
  );
}

// ─── Admin and Diagnostic Routes (Mounted before :id) ─────────────────────────

router.get("/admin/ipos/:id/data-health", async (req, res) => {
  try {
    const { id } = req.params;
    const ipo = await findIpoByIdOrSymbol(id);
    if (!ipo) return res.status(404).json({ success: false, error: "IPO not found" });

    const relatedIds = getRelatedIpoIds(ipo.id);
    const fin = await db.select().from(ipoFinancialsTable).where(inArray(ipoFinancialsTable.ipoId, relatedIds));
    const sub = await db.select().from(ipoSubscriptionHistoryTable).where(inArray(ipoSubscriptionHistoryTable.ipoId, relatedIds));
    const gmp = await db.select().from(ipoGmpHistoryTable).where(inArray(ipoGmpHistoryTable.ipoId, relatedIds));
    const docs = await db.select().from(ipoDocumentsTable).where(inArray(ipoDocumentsTable.ipoId, relatedIds));

    const coreFields = [ipo.name, ipo.priceBand, ipo.lotSize, ipo.issueSize, ipo.openDate, ipo.closeDate, ipo.listingDate];
    const filledCore = coreFields.filter((f) => f !== null && f !== undefined && f !== "TBA").length;

    return res.json({
      ipoId: ipo.id,
      company: ipo.name,
      coreDataCompleteness: Math.round((filledCore / coreFields.length) * 100),
      financialCompleteness: fin.length > 0 ? 100 : 0,
      subscriptionCompleteness: sub.length > 0 ? 100 : 0,
      gmpCompleteness: gmp.length > 0 ? 100 : 0,
      documentsCompleteness: docs.length > 0 ? 100 : 0,
      financialYearsCount: fin.length,
      documentsCount: docs.length,
      lastSyncAt: ipo.updatedAt,
    });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch data health" });
  }
});

// ─── Sub-Resource Endpoints (Mounted before single :id route) ─────────────────

router.get("/:id/gmp-history", async (req, res) => {
  try {
    const rawId = req.params.id;
    const ipo = await findIpoByIdOrSymbol(rawId);
    if (!ipo) {
      return res.status(404).json({ success: false, error: "IPO not found" });
    }

    const relatedIds = getRelatedIpoIds(ipo.id);
    const history = await db
      .select()
      .from(ipoGmpHistoryTable)
      .where(inArray(ipoGmpHistoryTable.ipoId, relatedIds))
      .orderBy(desc(ipoGmpHistoryTable.recordedAt));

    return res.json({
      success: true,
      ipoId: ipo.id,
      name: ipo.name,
      count: history.length,
      data: history,
    });
  } catch (error: any) {
    logger.error({ error, id: req.params.id }, "[GMP HISTORY API ERROR]");
    return res.status(500).json({ success: false, error: "GMP_HISTORY_FAILED" });
  }
});

router.get("/:id/subscription-history", async (req, res) => {
  try {
    const rawId = req.params.id;
    const ipo = await findIpoByIdOrSymbol(rawId);
    if (!ipo) {
      return res.status(404).json({ success: false, error: "IPO not found" });
    }

    const relatedIds = getRelatedIpoIds(ipo.id);
    const history = await db
      .select()
      .from(ipoSubscriptionHistoryTable)
      .where(inArray(ipoSubscriptionHistoryTable.ipoId, relatedIds))
      .orderBy(desc(ipoSubscriptionHistoryTable.capturedAt));

    return res.json({
      success: true,
      ipoId: ipo.id,
      name: ipo.name,
      count: history.length,
      data: history,
    });
  } catch (error: any) {
    logger.error({ error, id: req.params.id }, "[SUBSCRIPTION HISTORY API ERROR]");
    return res.status(500).json({ success: false, error: "SUBSCRIPTION_HISTORY_FAILED" });
  }
});

router.get("/:id/financials", async (req, res) => {
  try {
    const ipo = await findIpoByIdOrSymbol(req.params.id);
    if (!ipo) {
      return res.status(404).json({ success: false, error: "IPO not found" });
    }

    const financials = await db
      .select()
      .from(ipoFinancialsTable)
      .where(eq(ipoFinancialsTable.ipoId, ipo.id))
      .orderBy(ipoFinancialsTable.financialYear);

    return res.json(financials);
  } catch (err: any) {
    logger.error({ err, id: req.params.id }, "Failed to fetch financials");
    return res.status(500).json({ success: false, error: "Failed to fetch financials" });
  }
});

router.get("/:id/documents", async (req, res) => {
  try {
    const ipo = await findIpoByIdOrSymbol(req.params.id);
    if (!ipo) {
      return res.status(404).json({ success: false, error: "IPO not found" });
    }

    const dbDocs = await db
      .select()
      .from(ipoDocumentsTable)
      .where(eq(ipoDocumentsTable.ipoId, ipo.id));

    return res.json(dbDocs);
  } catch (err: any) {
    logger.error({ err, id: req.params.id }, "Failed to fetch documents");
    return res.status(500).json({ success: false, error: "Failed to fetch documents" });
  }
});

router.get("/:id/insights", async (req, res) => {
  try {
    const ipo = await findIpoByIdOrSymbol(req.params.id);
    if (!ipo) {
      return res.status(404).json({ success: false, error: "IPO not found" });
    }

    const sub = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipo.id)).limit(1);
    const subRecord = sub[0] || null;

    const { calculateMintScore } = await import("../services/scoringEngine");
    const insights = calculateMintScore(
      ipo.storedGmpPercent,
      subRecord?.total ?? null,
      subRecord?.qib ?? null,
      subRecord?.retail ?? null,
      ipo.rating,
      ipo.issueSize
    );

    return res.json(insights);
  } catch (err: any) {
    logger.error({ err, id: req.params.id }, "Failed to fetch insights");
    return res.status(500).json({ success: false, error: "Failed to fetch insights" });
  }
});

// ─── Primary Single IPO Detail (Mounted after specific sub-paths) ─────────────

router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { pan, appNum } = req.query as Record<string, string>;
    const row = await findIpoByIdOrSymbol(id);
    if (!row) {
      return res.status(404).json({ success: false, error: "IPO not found" });
    }

    const yfSym = getVerifiedYahooSymbol(row);
    let livePrice: YFPrice | null = null;
    if (yfSym) {
      livePrice = quoteRefreshQueue.getCachedQuote(yfSym);
      quoteRefreshQueue.enqueueRefresh([yfSym]);
    }
    const base = mapRowToIpo(row, livePrice);
    
    let allotmentCheck = null;
    if (pan || appNum) {
      const reg = getRegistrarForIpo(row.name);
      allotmentCheck = await checkAllotmentStatus(row.id, row.name, reg, pan, appNum);
    }

    const rhpDetails = getRhpDetailsForIpo(
      row.id,
      row.name,
      row.priceBand || "TBA",
      row.lotSize,
      row.issueSize || "TBA",
      getRegistrarForIpo(row.name)
    );

    return res.json({
      ...base,
      allotmentCheck,
      rhpDetails,
    });
  } catch (err: any) {
    logger.error({ err, id: req.params.id }, "GET /ipos/:id failed");
    return res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

export default router;
