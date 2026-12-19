import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";

export async function runDiagnostic(): Promise<void> {
  console.log("\n============================================================");
  console.log("RUNNING END-TO-END DATABASE & API DIAGNOSTIC FOR LIVE IPOS");
  console.log("============================================================\n");

  const allIpos = await db.select().from(iposTable);
  console.log(`Total IPO records in DB: ${allIpos.length}`);

  const liveOrUpcoming = allIpos.filter((i) => i.status === "live" || i.status === "upcoming" || i.status === "closed");

  console.log(`\nFound ${liveOrUpcoming.length} active/upcoming/closed IPOs. Inspected details:\n`);

  for (const ipo of liveOrUpcoming.slice(0, 10)) {
    console.log(`--- [IPO: ${ipo.name} (ID: ${ipo.id})] ---`);
    console.log(`Status: ${ipo.status} | Open: ${ipo.openDate} | Close: ${ipo.closeDate}`);
    console.log(`DB ipos.gmp: ${ipo.gmp} | ipos.gmpPercent: ${ipo.gmpPercent}`);

    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipo.id)).limit(1);
    if (sub) {
      console.log(`DB Subscriptions: Total: ${sub.total}x | Retail: ${sub.retail}x | QIB: ${sub.qib}x | NII: ${sub.nii}x | Updated: ${sub.updatedAt}`);
    } else {
      console.log(`DB Subscriptions: NONE FOUND (subscriptionsTable has no row for ${ipo.id})`);
    }

    const gmpHistory = await db.select().from(ipoGmpHistoryTable).where(eq(ipoGmpHistoryTable.ipoId, ipo.id)).orderBy(desc(ipoGmpHistoryTable.recordedAt)).limit(2);
    console.log(`DB GMP History count: ${gmpHistory.length}`);
    for (const h of gmpHistory) {
      console.log(`  -> Recorded: ${h.recordedAt} | GMP: ${h.gmp} | %: ${h.gmpPercent} | Source: ${h.source}`);
    }

    const subHistory = await db.select().from(ipoSubscriptionHistoryTable).where(eq(ipoSubscriptionHistoryTable.ipoId, ipo.id)).orderBy(desc(ipoSubscriptionHistoryTable.capturedAt)).limit(2);
    console.log(`DB Sub History count: ${subHistory.length}`);
    for (const h of subHistory) {
      console.log(`  -> Captured: ${h.capturedAt} | Total: ${h.total}x | Retail: ${h.retail}x | Source: ${h.source}`);
    }
    console.log("\n");
  }
}

if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
  runDiagnostic()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
