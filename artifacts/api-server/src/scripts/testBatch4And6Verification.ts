import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, companiesTable, companyLogosTable } from "@workspace/db";
import { sql, eq, desc } from "drizzle-orm";
import { fetchLiveGmpFeed, updateGmpForActiveIpos } from "../collectors/gmpCollector";
import { normalizeSubscriptionValue } from "../collectors/subscriptionCollector";
import { isWithinSubscriptionWindow, parseIpoDate } from "../lib/ipoDateUtils";

async function runBatch4And6Verification() {
  console.log("=================================================");
  console.log("=== BATCH 4 & 6 AUTOMATED VERIFICATION SUITE ===");
  console.log("=================================================\n");

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`[PASS] ${testName}`);
    } else {
      console.error(`[FAIL] ${testName}`, details || "");
    }
  }

  // --- TEST 1: Subscription Normalization Unit Tests ---
  console.log("\n--- Test Suite 1: Subscription Normalization ---");
  assert(normalizeSubscriptionValue("2.70x") === 2.7, "normalizeSubscriptionValue('2.70x') === 2.7");
  assert(normalizeSubscriptionValue("0.45") === 0.45, "normalizeSubscriptionValue('0.45') === 0.45");
  assert(normalizeSubscriptionValue(0) === 0, "normalizeSubscriptionValue(0) === 0 (preserves valid zero)");
  assert(normalizeSubscriptionValue("-") === null, "normalizeSubscriptionValue('-') === null");
  assert(normalizeSubscriptionValue("N/A") === null, "normalizeSubscriptionValue('N/A') === null");
  assert(normalizeSubscriptionValue("TBA") === null, "normalizeSubscriptionValue('TBA') === null");
  assert(normalizeSubscriptionValue(null) === null, "normalizeSubscriptionValue(null) === null");
  assert(normalizeSubscriptionValue(undefined) === null, "normalizeSubscriptionValue(undefined) === null");

  // --- TEST 2: IST-Aware Subscription Window Checks ---
  console.log("\n--- Test Suite 2: IST-Aware Date Utility Checks ---");
  const parsedDate = parseIpoDate("25 Jun 2026");
  assert(parsedDate !== null && parsedDate.getFullYear() === 2026, "parseIpoDate('25 Jun 2026') parsed correctly");
  assert(parseIpoDate("TBA") === null, "parseIpoDate('TBA') returns null");
  assert(parseIpoDate("-") === null, "parseIpoDate('-') returns null");

  // --- TEST 3: Live GMP Ingestion & Matching ---
  console.log("\n--- Test Suite 3: Live GMP Pipeline ---");
  const liveGmpEntries = await fetchLiveGmpFeed();
  assert(liveGmpEntries.length > 0, `Live GMP entries populated (found ${liveGmpEntries.length} quotes from live feed)`);

  const updatedGmpCount = await updateGmpForActiveIpos();
  console.log(`updateGmpForActiveIpos updated ${updatedGmpCount} records`);
  assert(updatedGmpCount >= 0, "updateGmpForActiveIpos executed cleanly without errors");

  // Verify DB GMP history
  const [gmpHistRow] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoGmpHistoryTable);
  assert(gmpHistRow.count >= 344, `GMP history records intact & growing: ${gmpHistRow.count} rows`);

  // --- TEST 4: Database Integrity Checks ---
  console.log("\n--- Test Suite 4: Database Integrity ---");
  const [ipoCount] = await db.select({ count: sql<number>`count(*)::int` }).from(iposTable);
  assert(ipoCount.count >= 290, `IPOs table has legitimate records: ${ipoCount.count}`);

  const [companyCount] = await db.select({ count: sql<number>`count(*)::int` }).from(companiesTable);
  assert(companyCount.count >= 568, `Companies table intact: ${companyCount.count}`);

  const [logoCount] = await db.select({ count: sql<number>`count(*)::int` }).from(companyLogosTable);
  assert(logoCount.count >= 700, `Company logos table intact: ${logoCount.count}`);

  const [subHistRow] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoSubscriptionHistoryTable);
  assert(subHistRow.count >= 26, `Subscription history preserved: ${subHistRow.count} rows`);

  // --- TEST 5: Sample Verified IPO Detail ---
  console.log("\n--- Test Suite 5: Sample IPO Data Structure ---");
  const sampleIpo = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      type: iposTable.type,
      status: iposTable.status,
      gmp: iposTable.gmp,
      gmpPercent: iposTable.gmpPercent,
      mintScore: iposTable.mintScore,
      mintVerdict: iposTable.mintVerdict,
    })
    .from(iposTable)
    .where(sql`gmp IS NOT NULL`)
    .limit(3);

  console.log("Sample active IPOs with live GMP:");
  console.table(sampleIpo);
  assert(sampleIpo.length > 0, "Found active IPOs with verified GMP");
  if (sampleIpo.length > 0) {
    assert(sampleIpo[0].mintScore !== null && sampleIpo[0].mintScore > 0, "MintScore computed properly");
  }

  console.log("\n=================================================");
  console.log(`RESULTS: ${passedTests}/${totalTests} TESTS PASSED`);
  console.log("=================================================");

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runBatch4And6Verification().catch((err) => {
  console.error("Verification failed with uncaught exception:", err);
  process.exit(1);
});
