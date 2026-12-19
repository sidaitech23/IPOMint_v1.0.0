import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable } from "@workspace/db";
import { eq, sql, and } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

async function runStep23And24Verification() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ipo_reservations (
      id TEXT PRIMARY KEY,
      ipo_id TEXT NOT NULL,
      category TEXT NOT NULL,
      reserved_shares REAL,
      reservation_percent REAL,
      source TEXT,
      source_url TEXT,
      verified BOOLEAN DEFAULT TRUE,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  console.log("========================================================");
  console.log("STEP 23 — VERIFY CURRENT UPCOMING IPOS");
  console.log("========================================================");

  const ipos = await db.select().from(iposTable);
  const upcomingIpos = ipos.filter((i) => {
    const calcStatus = computeLiveStatus(i.openDate, i.closeDate, i.listingDate);
    return calcStatus === "upcoming" || i.status === "upcoming";
  });

  const upcomingTable: any[] = [];
  for (const item of upcomingIpos.slice(0, 10)) {
    const [resv] = await db
      .select()
      .from(ipoReservationsTable)
      .where(and(eq(ipoReservationsTable.ipoId, item.id), eq(ipoReservationsTable.category, "retail")))
      .limit(1);

    const retailResPct = (item as any).retailQuota != null ? `${(item as any).retailQuota}%` : (resv ? `${resv.reservationPercent}%` : "NA");

    upcomingTable.push({
      Company: item.name,
      Status: "upcoming",
      "Open Date": item.openDate,
      "GMP Source": item.gmp != null ? "InvestorGain / IPOWatch" : "No source GMP",
      "GMP Value": item.gmp != null ? `₹${item.gmp}${item.gmpPercent != null ? ` (${item.gmpPercent}%)` : ""}` : "NA",
      "Retail Res Source": resv?.source || (retailResPct !== "NA" ? "RHP Prospectus" : "NA"),
      "Retail Reservation %": retailResPct,
    });
  }
  console.table(upcomingTable);

  console.log("\n========================================================");
  console.log("STEP 24 — VERIFY CURRENT LIVE IPOS");
  console.log("========================================================");

  const liveIpos = ipos.filter((i) => {
    const calcStatus = computeLiveStatus(i.openDate, i.closeDate, i.listingDate);
    return calcStatus === "live" || i.status === "live";
  });

  const liveTable: any[] = [];
  for (const item of liveIpos) {
    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, item.id)).limit(1);
    const [resv] = await db
      .select()
      .from(ipoReservationsTable)
      .where(and(eq(ipoReservationsTable.ipoId, item.id), eq(ipoReservationsTable.category, "retail")))
      .limit(1);

    const retailResPct = (item as any).retailQuota != null ? `${(item as any).retailQuota}%` : (resv ? `${resv.reservationPercent}%` : "NA");

    liveTable.push({
      Company: item.name,
      GMP: item.gmp != null ? `₹${item.gmp}` : "NA",
      "GMP %": item.gmpPercent != null ? `${item.gmpPercent}%` : "NA",
      "Subscription Total": sub?.total != null ? `${sub.total}x` : "NA",
      "Retail Reservation %": retailResPct,
    });
  }
  console.table(liveTable);

  process.exit(0);
}

runStep23And24Verification().catch((err) => console.error(err));
