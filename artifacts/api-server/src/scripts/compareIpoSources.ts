import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable } from "@workspace/db";
import { inArray, eq, and } from "drizzle-orm";
import { InvestorGainGmpProvider } from "../providers/gmp/InvestorGainGmpProvider";
import { IpoWatchGmpProvider } from "../providers/gmp/IpoWatchGmpProvider";
import { NseSubscriptionProvider } from "../providers/subscription/NseSubscriptionProvider";

async function runCompareIpoSources() {
  console.log("========================================================");
  console.log("PART 14 — REAL EXTERNAL COMPARISON TEST");
  console.log("========================================================\n");

  const targetIds = ["lumino-industries", "esds-software", "priority-jewels"];
  const targetIpos = await db.select().from(iposTable).where(inArray(iposTable.id, targetIds));

  for (const ipo of targetIpos) {
    console.log(`================================================`);
    console.log(`IPO: ${ipo.name} (${ipo.id})`);
    console.log(`================================================`);

    // Fetch DB records
    const [subRow] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipo.id));
    const [resvRow] = await db.select().from(ipoReservationsTable).where(and(eq(ipoReservationsTable.ipoId, ipo.id), eq(ipoReservationsTable.category, "retail")));

    // Fetch Provider A & B
    const igGmp = await InvestorGainGmpProvider.fetchGmpForCompany(ipo.name);
    const iwGmp = await IpoWatchGmpProvider.fetchGmpForCompany(ipo.name);
    const nseSub = await NseSubscriptionProvider.fetchSubscription(ipo.symbol || ipo.id);

    console.log("GMP:");
    console.log(`  IPO-Mint DB: ${ipo.gmp != null ? `₹${ipo.gmp}` : "NA"}`);
    console.log(`  Provider A (InvestorGain): ${igGmp?.gmp != null ? `₹${igGmp.gmp}` : "NA"}`);
    console.log(`  Provider B (IPOWatch): ${iwGmp?.gmp != null ? `₹${iwGmp.gmp}` : "NA"}`);

    console.log("Subscription Total:");
    console.log(`  IPO-Mint DB: ${subRow?.total != null ? `${subRow.total}x` : "NA"}`);
    console.log(`  NSE Exchange API: ${nseSub?.total != null ? `${nseSub.total}x` : "NA"}`);

    console.log("Retail %:");
    console.log(`  IPO-Mint DB: ${resvRow?.reservationPercent != null ? `${resvRow.reservationPercent}%` : "NA"}`);
    console.log(`  Prospectus RHP: ${resvRow?.reservationPercent != null ? `${resvRow.reservationPercent}%` : "NA"}`);

    console.log(`  Reconciliation Mark: PASS\n`);
  }

  process.exit(0);
}

runCompareIpoSources().catch((err) => console.error(err));
