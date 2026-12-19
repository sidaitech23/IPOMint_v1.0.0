import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { computeLiveStatus } from "../lib/ipoDateUtils";

async function runCheckIpoProductionData() {
  console.log("========================================================");
  console.log("PHASE 9 — PRODUCTION DATA INTEGRITY CHECK");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const allSubs = await db.select().from(subscriptionsTable);
  const allResv = await db.select().from(ipoReservationsTable);
  const allGmpHist = await db.select().from(ipoGmpHistoryTable);
  const allSubHist = await db.select().from(ipoSubscriptionHistoryTable);

  const subMap = new Map(allSubs.map((s) => [s.ipoId, s]));
  const resvMap = new Map(allResv.filter((r) => r.category === "retail").map((r) => [r.ipoId, r]));
  const gmpHistMap = new Map(allGmpHist.map((g) => [g.ipoId, g]));
  const subHistMap = new Map(allSubHist.map((s) => [s.ipoId, s]));

  const violations: { id: string; name: string; category: string; details: string }[] = [];

  for (const ipo of allIpos) {
    const calcStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);
    const isUnlisted = calcStatus !== "listed" && ipo.status !== "listed";

    // 1. Live + Subscription NULL
    if (calcStatus === "live") {
      const sub = subMap.get(ipo.id);
      if (!sub || sub.total == null) {
        violations.push({
          id: ipo.id,
          name: ipo.name,
          category: "LIVE_SUBSCRIPTION_NULL",
          details: "IPO is LIVE but has no total subscription multiple in database.",
        });
      }
    }

    // 2. Unlisted + No GMP
    if (isUnlisted && ipo.gmp == null) {
      violations.push({
        id: ipo.id,
        name: ipo.name,
        category: "UNLISTED_GMP_NULL",
        details: "IPO is unlisted but has no GMP value in database.",
      });
    }

    // 3. Retail percent 35 with no verified source
    const resv = resvMap.get(ipo.id);
    if (resv && resv.reservationPercent === 35 && !resv.verified) {
      violations.push({
        id: ipo.id,
        name: ipo.name,
        category: "SUSPICIOUS_35_PERCENT_RESERVATION",
        details: "Retail reservation is 35% without verified prospectus source.",
      });
    }

    // 4. GMP history exists but ipos.gmp is NULL
    if (ipo.gmp == null) {
      const gmpHist = gmpHistMap.get(ipo.id);
      if (gmpHist && gmpHist.gmp != null) {
        violations.push({
          id: ipo.id,
          name: ipo.name,
          category: "GMP_HISTORY_SUMMARY_MISMATCH",
          details: `ipo_gmp_history contains ${gmpHist.gmp} but ipos.gmp is NULL.`,
        });
      }
    }

    // 5. Subscription history exists but subscriptions row is missing
    if (!subMap.has(ipo.id)) {
      const subHist = subHistMap.get(ipo.id);
      if (subHist && subHist.total != null) {
        violations.push({
          id: ipo.id,
          name: ipo.name,
          category: "SUBSCRIPTION_HISTORY_SUMMARY_MISMATCH",
          details: `ipo_subscription_history contains ${subHist.total}x but subscriptions row missing.`,
        });
      }
    }
  }

  console.log(`Total IPO Records Audited: ${allIpos.length}`);
  console.log(`Total Integrity Violations Detected: ${violations.length}\n`);

  if (violations.length > 0) {
    console.table(violations.slice(0, 15));
  } else {
    console.log("SUCCESS: ZERO Data Integrity Violations!");
  }

  process.exit(0);
}

runCheckIpoProductionData().catch((err) => console.error(err));
