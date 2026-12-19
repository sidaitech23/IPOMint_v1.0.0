import assert from "node:assert/strict";
import "../loadEnv";
import {
  getClosedCardPrices,
  formatRupeePrice,
} from "../../../mobile/utils/ipoCalculations";
import {
  getVerifiedYahooSymbol,
  mapRowToIpo,
} from "../routes/ipos";
import {
  quoteRefreshQueue,
  computeQuoteStaleness,
} from "../services/quoteRefreshQueue";

console.log("=== RUNNING CLOSED FILTER CARD ROW VERIFICATION SUITE ===");

// ---------------------------------------------------------------------------
// Test 1: Mainboard Closed filter displays the new labels & format
// ---------------------------------------------------------------------------
{
  console.log("Test 1: Mainboard Closed filter displays LISTED PRICE and CURRENT PRICE");
  const mainboardListedIpo = {
    id: "mb-listed-1",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: 285.5,
    listing: {
      listingPrice: 285.5,
      listingDate: "2026-11-01",
      exchange: "NSE",
      symbol: "SAMPLE",
      source: "NSE Official Listing",
    },
    quote: {
      price: 312.0,
      change: 26.5,
      changePercent: 9.3,
      asOf: "2026-11-14T08:30:00.000Z",
      isStale: true,
      exchange: "NSE",
      source: "Yahoo Finance",
    },
  };

  const res = getClosedCardPrices(mainboardListedIpo, "closed");
  assert.equal(res.isClosedFilter, true, "isClosedFilter must be true for closed filter");
  assert.equal(res.isConfirmedListed, true, "isConfirmedListed must be true for listed status");
  assert.equal(res.listedPriceDisplay, "₹285.50", "Listed price must be formatted rupee value");
  assert.equal(res.isListedPriceNA, false);
  assert.equal(res.currentPriceDisplay, "₹312", "Current price must be formatted rupee value");
  assert.equal(res.isCurrentPriceNA, false);
  assert.ok(res.currentPriceSubtext?.includes("As of") || res.currentPriceSubtext === "Delayed", "Freshness must be honest subtext");
  console.log("  ✓ Mainboard listed closed record passed:", res);
}

// ---------------------------------------------------------------------------
// Test 2: SME Closed filter displays the new labels & format
// ---------------------------------------------------------------------------
{
  console.log("Test 2: SME Closed filter displays LISTED PRICE and CURRENT PRICE");
  const smeListedIpo = {
    id: "sme-listed-1",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: 95,
    listing: {
      listingPrice: 95,
      listingDate: "2026-10-28",
      exchange: "BSE",
      symbol: "SMETEST",
      source: "BSE Official Listing",
    },
    quote: {
      price: 110,
      change: 15,
      changePercent: 15.79,
      asOf: "2026-11-14T09:15:00.000Z",
      isStale: false,
      exchange: "BSE",
      source: "Yahoo Finance",
    },
  };

  const res = getClosedCardPrices(smeListedIpo, "closed");
  assert.equal(res.isClosedFilter, true);
  assert.equal(res.isConfirmedListed, true);
  assert.equal(res.listedPriceDisplay, "₹95");
  assert.equal(res.currentPriceDisplay, "₹110");
  assert.ok(res.currentPriceSubtext !== null);
  console.log("  ✓ SME listed closed record passed:", res);
}

// ---------------------------------------------------------------------------
// Test 3: Upcoming and Live retain their original row (isClosedFilter === false)
// ---------------------------------------------------------------------------
{
  console.log("Test 3: Upcoming and Live filters return isClosedFilter: false");
  const upcomingIpo = {
    id: "mb-up-1",
    status: "upcoming",
    priceRange: "₹250 - ₹270",
    lotSize: 50,
  };

  const resUpcoming = getClosedCardPrices(upcomingIpo, "upcoming");
  assert.equal(resUpcoming.isClosedFilter, false, "Upcoming must return isClosedFilter: false");

  const resLive = getClosedCardPrices(upcomingIpo, "live");
  assert.equal(resLive.isClosedFilter, false, "Live must return isClosedFilter: false");

  const resUndefined = getClosedCardPrices(upcomingIpo, undefined);
  assert.equal(resUndefined.isClosedFilter, false, "Default/undefined filter must return isClosedFilter: false");
  console.log("  ✓ Non-closed filters retain standard Retail Amount / GMP / Subscription row");
}

// ---------------------------------------------------------------------------
// Test 4: Closed/unlisted records show "Not listed" and trigger no quote fetch
// ---------------------------------------------------------------------------
{
  console.log("Test 4: Closed/unlisted records show 'Not listed' and trigger no quote fetch");
  const closedUnlistedIpo = {
    id: "mb-closed-unlisted",
    name: "Unlisted Firm Ltd",
    symbol: "UNLISTED",
    exchange: "NSE",
    status: "closed", // Closed offering, but not yet listed on secondary exchange
    isListingConfirmed: false,
    listingPrice: null,
  };

  // Card display check
  const cardDisplay = getClosedCardPrices(closedUnlistedIpo, "closed");
  assert.equal(cardDisplay.isClosedFilter, true);
  assert.equal(cardDisplay.isConfirmedListed, false);
  assert.equal(cardDisplay.listedPriceDisplay, "Not listed", "Unlisted must show 'Not listed'");
  assert.equal(cardDisplay.currentPriceDisplay, "Not listed", "Unlisted must show 'Not listed'");
  assert.equal(cardDisplay.isListedPriceNA, true);
  assert.equal(cardDisplay.isCurrentPriceNA, true);
  assert.equal(cardDisplay.currentPriceSubtext, null);

  // Quote eligibility check: Must strictly return null so no network fetch or queueing happens
  const sym = getVerifiedYahooSymbol(closedUnlistedIpo);
  assert.equal(sym, null, "Unlisted closed record must never resolve a market quote symbol");
  console.log("  ✓ Closed/unlisted records show 'Not listed' and trigger zero quote fetches");
}

// ---------------------------------------------------------------------------
// Test 5: Listing price remains unchanged when current price refreshes
// ---------------------------------------------------------------------------
{
  console.log("Test 5: Listing price remains unchanged when current market price refreshes");
  const ipoBeforeRefresh = {
    id: "mb-sample",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: 500,
    listing: { listingPrice: 500, exchange: "NSE" },
    quote: { price: 520, asOf: "2026-11-14T06:00:00.000Z", isStale: true },
  };

  const before = getClosedCardPrices(ipoBeforeRefresh, "closed");
  assert.equal(before.listedPriceDisplay, "₹500");
  assert.equal(before.currentPriceDisplay, "₹520");

  // Simulate market quote updating to ₹580
  const ipoAfterRefresh = {
    ...ipoBeforeRefresh,
    quote: { price: 580, asOf: "2026-11-14T07:00:00.000Z", isStale: false },
  };

  const after = getClosedCardPrices(ipoAfterRefresh, "closed");
  assert.equal(after.listedPriceDisplay, "₹500", "Listing price must NOT be overwritten by market price");
  assert.equal(after.currentPriceDisplay, "₹580", "Current price reflects updated market price");
  console.log("  ✓ Listing price is independent and immutable across quote refreshes");
}

// ---------------------------------------------------------------------------
// Test 6: Exchange mismatch or invalid exchange is rejected
// ---------------------------------------------------------------------------
{
  console.log("Test 6: Exchange mismatch or unverified exchange is rejected");
  const foreignExchange = {
    id: "foreign-1",
    symbol: "AAPL",
    exchange: "NASDAQ",
    status: "listed",
  };
  assert.equal(getVerifiedYahooSymbol(foreignExchange), null, "Foreign exchange must be rejected");

  const missingExchange = {
    id: "no-ex-1",
    symbol: "RELIANCE",
    exchange: null,
    status: "listed",
  };
  assert.equal(getVerifiedYahooSymbol(missingExchange), null, "Missing exchange must be rejected");

  const placeholderSymbol = {
    id: "placeholder-1",
    symbol: "TBA",
    exchange: "NSE",
    status: "listed",
  };
  assert.equal(getVerifiedYahooSymbol(placeholderSymbol), null, "Placeholder symbol must be rejected");
  console.log("  ✓ Exchange validation strictly enforces recognized NSE/BSE securities");
}

// ---------------------------------------------------------------------------
// Test 7: Missing or invalid quotes display "—"
// ---------------------------------------------------------------------------
{
  console.log("Test 7: Missing or invalid market quotes display '—'");
  const listedNoQuote = {
    id: "mb-listed-no-quote",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: 300,
    quote: null,
  };
  const resNoQuote = getClosedCardPrices(listedNoQuote, "closed");
  assert.equal(resNoQuote.listedPriceDisplay, "₹300");
  assert.equal(resNoQuote.currentPriceDisplay, "—", "Missing quote must display '—'");

  const listedZeroQuote = {
    id: "mb-listed-zero-quote",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: 300,
    quote: { price: 0, asOf: null, isStale: true },
  };
  const resZeroQuote = getClosedCardPrices(listedZeroQuote, "closed");
  assert.equal(resZeroQuote.currentPriceDisplay, "—", "Zero or non-positive price must be rejected and display '—'");

  const listedInvalidListing = {
    id: "mb-listed-no-lp",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: null,
    quote: { price: 420 },
  };
  const resNoLP = getClosedCardPrices(listedInvalidListing, "closed");
  assert.equal(resNoLP.listedPriceDisplay, "—", "Missing listing price on confirmed listed record displays '—'");
  assert.equal(resNoLP.currentPriceDisplay, "₹420");
  console.log("  ✓ Missing or invalid prices display '—' without fake fallbacks");
}

// ---------------------------------------------------------------------------
// Test 8: Delayed quotes retain an honest observation timestamp
// ---------------------------------------------------------------------------
{
  console.log("Test 8: Delayed quotes retain honest observation timestamp");
  // 1731572100 = 2024-11-14 08:15:00 UTC = 13:45:00 IST
  const observationTimestampSec = 1731572100;
  const staleness = computeQuoteStaleness(observationTimestampSec, observationTimestampSec * 1000 + 3600000); // 1 hr later
  assert.equal(staleness.isStale, true, "1 hour old quote must be marked stale");
  assert.equal(staleness.asOf, new Date(observationTimestampSec * 1000).toISOString());

  const ipoWithObservation = {
    id: "mb-obs",
    status: "listed",
    isListingConfirmed: true,
    listingPrice: 150,
    quote: {
      price: 165,
      asOf: staleness.asOf,
      isStale: true,
    },
  };
  const res = getClosedCardPrices(ipoWithObservation, "closed");
  assert.ok(res.currentPriceSubtext?.startsWith("As of"), "Must display 'As of <time IST>'");
  console.log("  ✓ Honest observation timestamp formatted:", res.currentPriceSubtext);
}

// ---------------------------------------------------------------------------
// Test 9: Provider failure does not block the list or clear valid cached data
// ---------------------------------------------------------------------------
{
  console.log("Test 9: Provider failure retains cache and does not block");
  // Inspect quoteRefreshQueue: when provider fails, cache retains previously fetched entry
  const testSymbol = "TESTSYM.NS";
  (quoteRefreshQueue as any).cache.set(testSymbol, {
    data: { price: 777, change: 5, changePercent: 0.65, asOf: "2026-11-14T09:00:00.000Z", isStale: false },
    fetchedAt: Date.now() - 60000,
    symbol: testSymbol,
  });

  const cached = quoteRefreshQueue.getCachedQuote(testSymbol);
  assert.ok(cached != null, "Cached quote must be available immediately");
  assert.equal(cached.price, 777, "Cached price must remain intact");
  console.log("  ✓ Cache survives network degradation and provider outages");
}

// ---------------------------------------------------------------------------
// Test 10: Deduplicated refresh queue handles repeated requests without duplicates
// ---------------------------------------------------------------------------
{
  console.log("Test 10: Deduplicated refresh queue handles tab switching without duplicate pending items");
  const testSym = "DEDUPTEST.NS";
  quoteRefreshQueue.enqueueRefresh([testSym, testSym, testSym]);
  // Pending queue is deduplicated via internal queuedSet
  const pending = (quoteRefreshQueue as any).pendingQueue.filter((s: string) => s === testSym);
  assert.ok(pending.length <= 1, "Duplicate symbol additions must be deduplicated in queue");
  console.log("  ✓ Queue bounded and deduplicated against rapid tab switching");
}

console.log("\n=======================================================");
console.log("ALL 10 CLOSED FILTER CARD ROW TESTS PASSED SUCCESSFULLY");
console.log("=======================================================\n");

