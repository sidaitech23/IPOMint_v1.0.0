import "../loadEnv";
import assert from "node:assert/strict";
import { getVerifiedYahooSymbol } from "../routes/ipos";
import { quoteRefreshQueue, QuoteRefreshQueue, isNormalMarketHoursApproximation } from "../services/QuoteRefreshQueue";

async function main() {
  console.log("================================================================================");
  console.log("   RUNNING STRICT ASSERTION SUITE: QUOTE ELIGIBILITY, CONTRACT & QUEUE CONCURRENCY");
  console.log("================================================================================\n");

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. STRICT ASSERTIONS: SYMBOL RESOLUTION & LISTING ELIGIBILITY
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("1. Testing Symbol Resolution & Listing Eligibility Guards...");

  // Positive: Valid NSE listed ticker
  assert.equal(
    getVerifiedYahooSymbol({ id: "tcs", symbol: "TCS", exchange: "NSE", status: "listed" }),
    "TCS.NS",
    "Valid NSE listed company must resolve to TCS.NS"
  );

  // Positive: Valid BSE listed ticker
  assert.equal(
    getVerifiedYahooSymbol({ id: "infy-bse", symbol: "500209", exchange: "BSE", status: "listed" }),
    "500209.BO",
    "Valid BSE listed company must resolve to 500209.BO"
  );

  // Positive: Case-insensitive status
  assert.equal(
    getVerifiedYahooSymbol({ id: "wipro", symbol: "WIPRO", exchange: "NSE", status: "Listed" }),
    "WIPRO.NS",
    "Case-insensitive 'Listed' must be accepted"
  );

  // Negative: Upcoming status strictly rejected
  assert.equal(
    getVerifiedYahooSymbol({ id: "upcoming-1", symbol: "RELIANCE", exchange: "NSE", status: "upcoming" }),
    null,
    "Upcoming IPO must strictly return null ticker"
  );

  // Negative: Closed status strictly rejected (unlisted records do not trade)
  assert.equal(
    getVerifiedYahooSymbol({ id: "closed-1", symbol: "TCS", exchange: "NSE", status: "closed" }),
    null,
    "Closed status must strictly return null ticker"
  );

  // Negative: Closed status with historical/stray listingPrice must STILL be rejected (not listed)
  assert.equal(
    getVerifiedYahooSymbol({ id: "closed-2", symbol: "TCS", exchange: "NSE", status: "closed", listingPrice: 3500 }),
    null,
    "Closed status with listingPrice must strictly return null ticker (only status === 'listed' qualifies)"
  );

  // Negative: Null or missing exchange strictly rejected (never default to NSE)
  assert.equal(
    getVerifiedYahooSymbol({ id: "no-ex", symbol: "INFY", exchange: null, status: "listed" }),
    null,
    "Missing exchange must strictly return null"
  );

  // Negative: Unrecognized / foreign exchange strictly rejected
  assert.equal(
    getVerifiedYahooSymbol({ id: "foreign-ex", symbol: "INFY", exchange: "NYSE", status: "listed" }),
    null,
    "Foreign exchange NYSE must strictly return null"
  );

  // Negative: Placeholders strictly rejected
  const placeholders = ["TBA", "NA", "N/A", "NONE", "NULL", "TBD", "-", "--"];
  for (const p of placeholders) {
    assert.equal(
      getVerifiedYahooSymbol({ id: `ph-${p}`, symbol: p, exchange: "NSE", status: "listed" }),
      null,
      `Placeholder ticker '${p}' must strictly return null`
    );
  }

  // Negative: Syntax invalid ticker strictly rejected
  assert.equal(
    getVerifiedYahooSymbol({ id: "invalid-syntax", symbol: "INV@LID#$$$", exchange: "NSE", status: "listed" }),
    null,
    "Syntax-invalid ticker must strictly return null"
  );

  console.log("   -> All Symbol Resolution & Listing Eligibility Assertions PASSED.\n");

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. STRICT ASSERTIONS: NULLABLE CHANGE FIELDS (WHEN PREVIOUS CLOSE IS OMITTED)
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("2. Testing Nullable Change Fields on Missing Previous Close...");

  // Mock a controlled QuoteRefreshQueue instance to test quote data calculations
  const testQueue = new QuoteRefreshQueue();

  // Test with real quote fetch for TCS.NS to verify real provider parsing
  const realQuote = await testQueue.fetchQuote("TCS.NS");
  assert.ok(realQuote !== null, "Real quote for TCS.NS must not be null");
  assert.ok(typeof realQuote.price === "number" && realQuote.price > 0, "Quote price must be positive number");
  assert.ok(typeof realQuote.isStale === "boolean", "isStale must be boolean");

  if (realQuote.previousClose != null) {
    assert.ok(typeof realQuote.change === "number", "When previousClose is present, change must be a number");
    assert.ok(typeof realQuote.changePercent === "number", "When previousClose is present, changePercent must be a number");
    const expectedChange = Math.round((realQuote.price - realQuote.previousClose) * 100) / 100;
    assert.equal(realQuote.change, expectedChange, "Change must match price - previousClose exactly");
  } else {
    // When previousClose is null, change and changePercent must strictly be null (not 0)
    assert.equal(realQuote.change, null, "When previousClose is null, change must strictly be null");
    assert.equal(realQuote.changePercent, null, "When previousClose is null, changePercent must strictly be null");
  }

  console.log("   -> Real Quote Contract Assertions PASSED.");
  console.log(`      TCS.NS: Price=₹${realQuote.price}, Change=${realQuote.change ?? "null"}, ChangePercent=${realQuote.changePercent ?? "null"}%, PreviousClose=${realQuote.previousClose ?? "null"}, Stale=${realQuote.isStale}\n`);

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. STRICT ASSERTIONS: QUEUE CONCURRENCY & OVERLAPPING REQUESTS (A-D then E)
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("3. Testing Overlapping Queue Requests (A-D enqueued, then E while workers busy)...");

  // Create isolated queue instance
  const isolatedQueue = new QuoteRefreshQueue();

  // Use 5 real valid tickers to test end-to-end background fetch and drain
  const tickersGroup1 = ["TCS.NS", "INFY.NS", "WIPRO.NS", "HCLTECH.NS"]; // 4 items (fills MAX_CONCURRENCY=4)
  const ticker5 = "RELIANCE.NS"; // 5th item added while group 1 is in-flight

  // Clear before test
  isolatedQueue.clear();

  // Enqueue group 1
  isolatedQueue.enqueueRefresh(tickersGroup1);
  const statsAfterGroup1 = isolatedQueue.getQueueStats();
  console.log(`   After enqueuing A-D: In-Flight=${statsAfterGroup1.inFlight}, Pending=${statsAfterGroup1.pending}`);
  assert.equal(statsAfterGroup1.inFlight, 4, "All 4 concurrency slots must be occupied by A-D");

  // Immediately enqueue E while workers are busy
  isolatedQueue.enqueueRefresh([ticker5]);
  const statsAfterItem5 = isolatedQueue.getQueueStats();
  console.log(`   After enqueuing E while workers busy: In-Flight=${statsAfterItem5.inFlight}, Pending=${statsAfterItem5.pending}`);
  assert.equal(statsAfterItem5.inFlight, 4, "In-flight must remain capped at MAX_CONCURRENCY=4");
  assert.equal(statsAfterItem5.pending, 1, "Item E must be safely queued in pending queue without dropping");

  // Wait for complete queue drain
  console.log("   Awaiting full queue drain...");
  await isolatedQueue.waitForDrain();

  const statsAfterDrain = isolatedQueue.getQueueStats();
  console.log(`   After drain: In-Flight=${statsAfterDrain.inFlight}, Pending=${statsAfterDrain.pending}, Cached=${statsAfterDrain.cached}`);
  assert.equal(statsAfterDrain.inFlight, 0, "In-flight must be 0 after drain");
  assert.equal(statsAfterDrain.pending, 0, "Pending queue must be 0 after drain");
  assert.equal(statsAfterDrain.cached, 5, "All 5 items (A, B, C, D, AND E) must be cached successfully");

  // Verify all 5 entries can be retrieved synchronously from cache
  for (const sym of [...tickersGroup1, ticker5]) {
    const cached = isolatedQueue.getCachedQuote(sym);
    assert.ok(cached !== null, `Cached quote for ${sym} must exist after queue drain`);
    assert.ok(cached.price > 0, `Cached quote for ${sym} must have positive price`);
  }

  console.log("   -> Overlapping Queue Assertions PASSED: Item E was not dropped and completed cleanly.\n");

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. STRICT ASSERTIONS: QUEUE DEDUPLICATION
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("4. Testing Queue Deduplication...");
  isolatedQueue.clear();

  // Enqueue duplicate symbols in single batch and repeated calls
  isolatedQueue.enqueueRefresh(["TCS.NS", "TCS.NS", "INFY.NS"]);
  isolatedQueue.enqueueRefresh(["TCS.NS", "INFY.NS"]);

  const dedupStats = isolatedQueue.getQueueStats();
  assert.equal(dedupStats.inFlight, 2, "Only 2 unique symbols (TCS.NS, INFY.NS) must be active");
  assert.equal(dedupStats.pending, 0, "No duplicate pending items should exist");

  await isolatedQueue.waitForDrain();
  console.log("   -> Queue Deduplication Assertions PASSED.\n");

  console.log("================================================================================");
  console.log("   ALL STRICT ASSERTIONS COMPLETED SUCCESSFULLY (EXIT 0)                        ");
  console.log("================================================================================");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("ASSERTION FAILURE:", err);
    process.exit(1);
  });
