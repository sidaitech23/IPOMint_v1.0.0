/**
 * Canonical calculation and parsing helpers for IPO details, pricing, timelines and fallbacks.
 * Shared between mobile screens and automated regression test suites.
 */

/**
 * Extracts the maximum positive price from a price string, supporting decimals, commas, and price bands.
 * Example: "₹259.00 - ₹272.00" -> 272
 * Example: "₹1,450.50" -> 1450.5
 * Example: "TBA" -> 0
 */
export function parsePriceNumber(priceStr: string | null | undefined): number {
  if (!priceStr) return 0;
  const matches = priceStr.replace(/,/g, "").match(/\d+(?:\.\d+)?/g);
  if (!matches) return 0;
  const values = matches.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return values.length ? Math.max(...values) : 0;
}

/**
 * Formats a raw price band string:
 * 1. Strips trailing `.00` (e.g. "₹259.00 - ₹272.00" -> "₹259 - ₹272")
 * 2. Replaces "NA", "N/A", "TBA", "0", "₹0", "Not yet announced", empty or null with "NA"
 */
export function formatPriceBand(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "NA";
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === "-" ||
    trimmed === "—" ||
    /^n\/?a$/i.test(trimmed) ||
    /^tba(\s*[-–]\s*tba)?$/i.test(trimmed) ||
    /^₹?0(\.00)?(\s*[-–]\s*₹?0(\.00)?)?$/i.test(trimmed) ||
    trimmed.toLowerCase() === "not yet announced"
  ) {
    return "NA";
  }
  return trimmed.replace(/\.00(?=[^\d]|$)/g, "");
}

/**
 * Calculates genuine one-lot upper band value without hardcoded fallbacks.
 * Returns 0 when price or lot size is unannounced.
 */
export function calculateOneLotValue(
  maxPrice: number,
  lotSize: number | null | undefined
): number {
  const lot = Number(lotSize) || 0;
  if (maxPrice > 0 && lot > 0) {
    return maxPrice * lot;
  }
  return 0;
}

/**
 * Calculates estimated listing price (Issue Upper Band + Verified GMP).
 * Strictly requires a announced price (> 0); returns null if price is unannounced or GMP is absent.
 */
export function calculateEstimatedListing(
  maxPrice: number,
  gmpValue: number | null | undefined
): number | null {
  if (maxPrice <= 0 || gmpValue == null) {
    return null;
  }
  const gmp = Number(gmpValue);
  if (!Number.isFinite(gmp)) {
    return null;
  }
  return maxPrice + gmp;
}

export type TimelineStepStatus = "completed" | "current" | "upcoming";

export interface TimelineSteps {
  offerStart: TimelineStepStatus;
  offerEnd: TimelineStepStatus;
  allotment: TimelineStepStatus;
  listing: TimelineStepStatus;
}

/**
 * Computes step status progression based strictly on issue status.
 * Upcoming issues never mark start or end as completed.
 */
export function getTimelineStepStatuses(statusStr: string | null | undefined): TimelineSteps {
  const s = (statusStr || "").trim().toLowerCase();
  const offerStart: TimelineStepStatus = ["live", "closed", "listed"].includes(s)
    ? "completed"
    : "upcoming";
  const offerEnd: TimelineStepStatus =
    s === "live"
      ? "current"
      : ["closed", "listed"].includes(s)
      ? "completed"
      : "upcoming";
  const allotment: TimelineStepStatus = "upcoming";
  const listing: TimelineStepStatus = s === "listed" ? "completed" : "upcoming";

  return { offerStart, offerEnd, allotment, listing };
}

/**
 * Formats mint score and verdict without fabricated defaults (e.g. 54 or "Average").
 */
export function formatMintScoreDisplay(score: unknown, verdict: unknown): {
  scoreText: string;
  verdictText: string;
  arcPercent: number;
} {
  const numScore = typeof score === "number" && Number.isFinite(score) ? score : null;
  const scoreText = numScore !== null ? String(numScore) : "—";
  const verdictText = typeof verdict === "string" && verdict.trim() ? verdict : "Not available";
  const arcPercent = numScore !== null ? Math.max(0, Math.min(100, numScore)) : 0;

  return { scoreText, verdictText, arcPercent };
}

export interface ClosedCardPrices {
  isClosedFilter: boolean;
  isConfirmedListed: boolean;
  listedPriceDisplay: string;
  isListedPriceNA: boolean;
  currentPriceDisplay: string;
  isCurrentPriceNA: boolean;
  currentPriceSubtext: string | null;
}

/**
 * Formats a numeric price into a rupee string with Indian numbering (e.g. 285 -> ₹285, 285.5 -> ₹285.50)
 */
export function formatRupeePrice(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
    return "—";
  }
  const formatted = val % 1 === 0
    ? val.toLocaleString("en-IN")
    : val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₹${formatted}`;
}

/**
 * Computes display values and states for the second row of an IPO card when the Closed filter is active.
 * 
 * Rules:
 * 1. Only applies when selectedFilter === "closed".
 * 2. Closed but not yet listed:
 *    - Both LISTED PRICE and CURRENT PRICE display "Not listed".
 *    - No market quote is requested.
 * 3. Confirmed listed:
 *    - LISTED PRICE displays verified listing price (₹XXX), or "—" if unavailable.
 *      Never substitutes issue price, upper price band, GMP estimated listing price, or intraday quote.
 *    - CURRENT PRICE displays verified market quote price (₹XXX) or "—" if unavailable.
 *      Never substitutes GMP or issue price as fallback.
 *      Stale/delayed current quotes display "Delayed" or "As of <time IST>".
 */
export function getClosedCardPrices(
  ipo: {
    status?: string | null;
    isListingConfirmed?: boolean | null;
    listingPrice?: number | null;
    listing?: {
      listingPrice?: number | null;
      listingDate?: string | null;
      exchange?: string | null;
      symbol?: string | null;
      source?: string | null;
    } | null;
    quote?: {
      price?: number | null;
      change?: number | null;
      changePercent?: number | null;
      asOf?: string | null;
      isStale?: boolean | null;
      exchange?: string | null;
      source?: string | null;
    } | null;
  },
  selectedFilter?: string | null
): ClosedCardPrices {
  const isClosedFilter = (selectedFilter || "").trim().toLowerCase() === "closed";
  if (!isClosedFilter) {
    return {
      isClosedFilter: false,
      isConfirmedListed: false,
      listedPriceDisplay: "—",
      isListedPriceNA: true,
      currentPriceDisplay: "—",
      isCurrentPriceNA: true,
      currentPriceSubtext: null,
    };
  }

  // Confirmed listed check:
  // Must be officially confirmed listed (status === 'listed' or isListingConfirmed === true or has verified listingPrice)
  const isConfirmedListed =
    (ipo.status || "").trim().toLowerCase() === "listed" ||
    ipo.isListingConfirmed === true ||
    (typeof ipo.listingPrice === "number" && ipo.listingPrice > 0) ||
    (typeof ipo.listing?.listingPrice === "number" && ipo.listing.listingPrice > 0);

  if (!isConfirmedListed) {
    return {
      isClosedFilter: true,
      isConfirmedListed: false,
      listedPriceDisplay: "Not listed",
      isListedPriceNA: true,
      currentPriceDisplay: "Not listed",
      isCurrentPriceNA: true,
      currentPriceSubtext: null,
    };
  }

  // 1. Listed Price
  let listedPriceDisplay = "—";
  let isListedPriceNA = true;
  const rawListed = typeof ipo.listing?.listingPrice === "number" ? ipo.listing.listingPrice : ipo.listingPrice;
  if (typeof rawListed === "number" && Number.isFinite(rawListed) && rawListed > 0) {
    listedPriceDisplay = formatRupeePrice(rawListed);
    isListedPriceNA = false;
  }

  // 2. Current Price
  let currentPriceDisplay = "—";
  let isCurrentPriceNA = true;
  let currentPriceSubtext: string | null = null;
  const quote = ipo.quote;
  const rawCurrent = quote?.price;
  if (typeof rawCurrent === "number" && Number.isFinite(rawCurrent) && rawCurrent > 0) {
    currentPriceDisplay = formatRupeePrice(rawCurrent);
    isCurrentPriceNA = false;

    // Honest freshness subtext:
    // Indian exchange quotes (NSE/BSE) from Yahoo Finance are delayed feeds.
    // Display "As of <time IST>" from provider observation timestamp, or "Delayed" if missing.
    // Never label as "Live" solely because the backend fetched it recently.
    if (quote?.asOf) {
      try {
        const d = new Date(quote.asOf);
        if (!isNaN(d.getTime())) {
          const timeStr = d.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
            timeZone: "Asia/Kolkata",
          });
          currentPriceSubtext = `As of ${timeStr}`;
        } else {
          currentPriceSubtext = "Delayed";
        }
      } catch {
        currentPriceSubtext = "Delayed";
      }
    } else {
      currentPriceSubtext = "Delayed";
    }
  }

  return {
    isClosedFilter: true,
    isConfirmedListed: true,
    listedPriceDisplay,
    isListedPriceNA,
    currentPriceDisplay,
    isCurrentPriceNA,
    currentPriceSubtext,
  };
}

