import "../loadEnv";
import { db, iposTable, companiesTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, userWatchlistTable, subscriptionsTable } from "@workspace/db";
import { or, eq, like } from "drizzle-orm";

async function main() {
  const ipos = await db.select().from(iposTable).where(like(iposTable.id, "%zetwerk%"));
  console.log("=== ZETWERK IPOS IN DB ===");
  console.log(JSON.stringify(ipos, null, 2));

  for (const ipo of ipos) {
    if (ipo.companyId) {
      const comp = await db.select().from(companiesTable).where(eq(companiesTable.id, ipo.companyId));
      console.log(`=== COMPANY FOR ${ipo.id} ===`, JSON.stringify(comp, null, 2));
    }
  }

  const gmp = await db.select().from(ipoGmpHistoryTable).where(
    or(eq(ipoGmpHistoryTable.ipoId, "zetwerk"), eq(ipoGmpHistoryTable.ipoId, "zetwerk-manufacturing"))
  );
  console.log("=== ZETWERK GMP SNAPSHOTS ===", JSON.stringify(gmp, null, 2));

  const subs = await db.select().from(ipoSubscriptionHistoryTable).where(
    or(eq(ipoSubscriptionHistoryTable.ipoId, "zetwerk"), eq(ipoSubscriptionHistoryTable.ipoId, "zetwerk-manufacturing"))
  );
  console.log("=== ZETWERK SUBSCRIPTION SNAPSHOTS ===", JSON.stringify(subs, null, 2));

  const liveSubs = await db.select().from(subscriptionsTable).where(
    or(eq(subscriptionsTable.ipoId, "zetwerk"), eq(subscriptionsTable.ipoId, "zetwerk-manufacturing"))
  );
  console.log("=== ZETWERK LIVE SUBSCRIPTIONS ===", JSON.stringify(liveSubs, null, 2));

  const watchlists = await db.select().from(userWatchlistTable).where(
    or(eq(userWatchlistTable.ipoId, "zetwerk"), eq(userWatchlistTable.ipoId, "zetwerk-manufacturing"))
  );
  console.log("=== ZETWERK WATCHLISTS ===", JSON.stringify(watchlists, null, 2));
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
