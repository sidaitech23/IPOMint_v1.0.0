import "../loadEnv";
import assert from "node:assert/strict";
import { db, iposTable } from "@workspace/db";
import { inArray } from "drizzle-orm";
import { getVerifiedYahooSymbol } from "../routes/ipos";
import { quoteRefreshQueue, isNormalMarketHoursApproximation } from "../services/QuoteRefreshQueue";

const TARGET_8_IDS = [
  "amagi-media-labs",
  "acevector",
  "bls-polymers",
  "bombay-coated-and-specia",
  "m-k-sons-fine-jewels",
  "sme-star-imaging-path-lab",
  "sme-3b-films",
  "sme-arunaya-organics",
];

async function main() {
  console.log("================================================================================");
  console.log("   QUOTE ELIGIBILITY & REAL MARKET DATA VERIFICATION (WITH STRICT ASSERTIONS)   ");
  console.log("================================================================================\n");

  console.log(`Normal Indian Market Hours (Approximation): ${isNormalMarketHoursApproximation()}\n`);

  // 1. Verify that the 8 target records in DB have status === 'closed' and return null tickers
  console.log("1. Auditing Target 8 Database Records for Secondary Market Quote Eligibility...");
  const targetRows = await db.select().from(iposTable).where(inArray(iposTable.id, TARGET_8_IDS));
  assert.equal(targetRows.length, 8, "All 8 target records must exist in DB");

  for (const row of targetRows) {
    const sym = getVerifiedYahooSymbol(row);
    console.log(`   [${row.id}] status='${row.status}' symbol='${row.symbol}' -> Resolved: ${sym ?? "null (ineligible)"}`);
    assert.equal(
      sym,
      null,
      `Target record ${row.id} has status='${row.status}' and must NOT be eligible for secondary market quotes (null)`
    );
  }
  console.log("   -> Verified: All 8 target records are strictly ineligible for quotes (status='closed').\n");

  // 2. Test negative eligibility guards with strict assertions
  console.log("2. Testing Negative Eligibility Guards with Strict Assertions...");
  const negativeCases = [
    { id: "test-unlisted-1", symbol: "RELIANCE", exchange: "NSE", status: "upcoming", desc: "Upcoming status (not listed)" },
    { id: "test-unlisted-2", symbol: "TCS", exchange: "NSE", status: "closed", desc: "Closed status without listing" },
    { id: "test-unlisted-3", symbol: "TCS", exchange: "NSE", status: "closed", listingPrice: 3500, desc: "Closed status with listingPrice" },
    { id: "test-no-exchange", symbol: "INFY", exchange: null, status: "listed", desc: "Listed with null exchange" },
    { id: "test-unknown-ex", symbol: "INFY", exchange: "NYSE", status: "listed", desc: "Listed with unrecognized foreign exchange" },
    { id: "test-placeholder-1", symbol: "TBA", exchange: "NSE", status: "listed", desc: "Listed with placeholder ticker 'TBA'" },
    { id: "test-placeholder-2", symbol: "-", exchange: "BSE", status: "listed", desc: "Listed with placeholder ticker '-'" },
    { id: "test-syntax-invalid", symbol: "INVALID_TICKER$$$", exchange: "NSE", status: "listed", desc: "Syntax regex failure" },
  ];

  for (const c of negativeCases) {
    const res = getVerifiedYahooSymbol(c as any);
    assert.equal(res, null, `Negative guard failed for: ${c.desc}`);
    console.log(`   PASS: ${c.desc}`);
  }
  console.log("   -> All Negative Eligibility Guards PASSED.\n");

  // 3. Test positive listed instruments against real Yahoo Finance market quotes
  console.log("3. Testing Positive Listed Instruments (NSE & BSE)...");
  const positiveCases = [
    { id: "tcs-nse", symbol: "TCS", exchange: "NSE", status: "listed", expectedTicker: "TCS.NS" },
    { id: "infy-nse", symbol: "INFY", exchange: "NSE", status: "listed", expectedTicker: "INFY.NS" },
    { id: "infy-bse", symbol: "INFY", exchange: "BSE", status: "listed", expectedTicker: "INFY.BO" },
  ];

  for (const p of positiveCases) {
    const res = getVerifiedYahooSymbol(p as any);
    assert.equal(res, p.expectedTicker, `Symbol resolution failed for ${p.id}`);

    const quote = await quoteRefreshQueue.fetchQuote(res);
    assert.ok(quote !== null, `Quote fetch for ${res} must not be null`);
    assert.ok(typeof quote.price === "number" && quote.price > 0, `Quote price for ${res} must be positive`);
    assert.ok(typeof quote.isStale === "boolean", `isStale for ${res} must be boolean`);
    console.log(`   PASS: ${res} -> Price: ₹${quote.price}, Change: ${quote.change ?? "null"}, ChangePercent: ${quote.changePercent ?? "null"}%, Stale: ${quote.isStale}`);
  }

  console.log("\n================================================================================");
  console.log("   ALL QUOTE ELIGIBILITY & FRESHNESS CHECKS PASSED (EXIT 0)                     ");
  console.log("================================================================================");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("FAILURE in verifyQuoteEligibility:", err);
    process.exit(1);
  });
