import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable } from "@workspace/db";
import { isNotNull } from "drizzle-orm";

async function runCheckMarketDataConsistency() {
  console.log("========================================================");
  console.log("PART 17 — DATABASE/API CONSISTENCY CHECK");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const allGmpHist = await db.select().from(ipoGmpHistoryTable);
  const allResv = await db.select().from(ipoReservationsTable);

  const gmpHistMap = new Map(allGmpHist.map((g) => [g.ipoId, g]));
  const resvMap = new Map(allResv.filter((r) => r.category === "retail").map((r) => [r.ipoId, r]));

  let issuesFound = 0;

  for (const ipo of allIpos) {
    // Check 1: GMP history has value but current ipos.gmp is null
    if (ipo.gmp == null) {
      const hist = gmpHistMap.get(ipo.id);
      if (hist && hist.gmp != null) {
        console.log(`[MISMATCH] ${ipo.name} (${ipo.id}): ipo_gmp_history has ₹${hist.gmp} but ipos.gmp is NULL.`);
        issuesFound++;
      }
    }

    // Check 2: Unverified 35% reservation fallback
    const resv = resvMap.get(ipo.id);
    if (resv && resv.reservationPercent === 35 && !resv.verified) {
      console.log(`[UNVERIFIED 35%] ${ipo.name} (${ipo.id}): retail reservation is 35% with unverified source.`);
      issuesFound++;
    }
  }

  console.log(`\nMarket Data Consistency Audit Complete: ${issuesFound} issues detected.`);
  process.exit(0);
}

runCheckMarketDataConsistency().catch((err) => console.error(err));
