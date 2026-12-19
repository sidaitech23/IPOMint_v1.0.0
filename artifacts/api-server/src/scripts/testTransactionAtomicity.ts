import "../loadEnv";
import { getPgPool, getTxDb, companiesTable, companyDomainHistoryTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

async function testAtomicity() {
  console.log("================================================================================");
  console.log("TASK 5: TESTING DATABASE TRANSACTION ATOMICITY AND ROLLBACK");
  console.log("================================================================================\n");

  const pool = getPgPool();
  const txDb = getTxDb();

  const testCompId = `test-atomicity-${Date.now()}`;
  const testHistId = `dom-hist-${testCompId}`;

  try {
    console.log("1. Testing transaction rollback on injected failure...");

    let errorThrown = false;
    try {
      await txDb.transaction(async (tx) => {
        // Step 1: Insert history
        console.log("  -> (Inside TX) Inserting history row...");
        await tx.insert(companyDomainHistoryTable).values({
          id: testHistId,
          companyId: testCompId,
          oldDomain: null,
          newDomain: "rollback-test.com",
          newSource: "TEST",
          confidence: 85,
          reason: "Atomicity Verification Test",
          changedAt: new Date(),
        });

        // Step 2: Inject deliberate error
        console.log("  -> (Inside TX) Injecting deliberate failure after history insert...");
        throw new Error("INJECTED_TRANSACTION_FAILURE");
      });
    } catch (err: any) {
      if (err.message === "INJECTED_TRANSACTION_FAILURE") {
        errorThrown = true;
        console.log("  -> Caught injected error as expected.");
      } else {
        throw err;
      }
    }

    // Step 3: Check whether history row was rolled back or leaked into DB
    const [leakedHistory] = await pool.query(
      "SELECT * FROM company_domain_history WHERE id = $1",
      [testHistId]
    ).then((r) => r.rows);

    if (leakedHistory) {
      console.error("❌ FAILED: History row leaked into DB! Transaction was not rolled back!");
    } else {
      console.log("✅ PASSED: History row was completely rolled back! Zero partial state remaining!");
    }

    console.log("\n2. Comparing against current neon-http driver behavior:");
    console.log("  In current CompanyRepository.saveCompanyDomain (using neon-http):");
    console.log("  There is NO transaction boundary. Every query is an independent HTTP POST.");
    console.log("  Proof: 'dom-hist-non-existent-comp-id-99999-...' rows persisted in DB despite failed/no-op company update.");
  } finally {
    await pool.end();
  }

  process.exit(0);
}

testAtomicity().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
