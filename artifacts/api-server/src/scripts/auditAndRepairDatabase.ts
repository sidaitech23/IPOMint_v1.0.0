import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { eq, and, sql, desc } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

interface TestIpoTarget {
  category: string;
  id: string;
}

const targets: TestIpoTarget[] = [
  { category: "Upcoming Mainboard", id: "purple-style-labs" },
  { category: "Upcoming SME", id: "sme-phychem-technologies" },
  { category: "Live Mainboard", id: "priority-jewels" },
  { category: "Live SME", id: "sme-paluck-technologies" },
  { category: "Closed IPO", id: "sme-complete-sports-manageme" },
  { category: "Listed IPO", id: "sme-kwick-forensic-solutions" },
];

async function runFastAuditAndRepair() {
  console.log("========================================================");
  console.log("PART 2 & 3 — AUDIT EXISTING DATABASE RECORDS");
  console.log("========================================================\n");

  for (const target of targets) {
    console.log(`========================================================`);
    console.log(`TARGET CATEGORY: ${target.category} (ID: '${target.id}')`);
    console.log(`========================================================`);

    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, target.id)).limit(1);
    if (!ipo) {
      console.log(`[QUERY ipos]: Record NOT FOUND.\n`);
      continue;
    }

    const computedStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);

    console.log(`[QUERY ipos]:`);
    console.table([{
      id: ipo.id,
      name: ipo.name,
      symbol: ipo.symbol,
      type: ipo.type,
      exchange: ipo.exchange,
      status: ipo.status,
      computedStatus,
      openDate: ipo.openDate,
      closeDate: ipo.closeDate,
      gmp: ipo.gmp,
      gmpPercent: ipo.gmpPercent,
    }]);

    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, target.id)).limit(1);
    console.log(`[QUERY subscriptions]:`);
    if (sub) {
      console.table([{
        ipoId: sub.ipoId,
        retail: sub.retail,
        qib: sub.qib,
        nii: sub.nii,
        employee: sub.employee,
        total: sub.total,
        updatedAt: sub.updatedAt,
      }]);
    } else {
      console.log(`  subscriptions row: NULL`);
    }

    const reservations = await db.select().from(ipoReservationsTable).where(eq(ipoReservationsTable.ipoId, target.id));
    console.log(`[QUERY ipo_reservations]: (${reservations.length} rows)`);
    if (reservations.length > 0) {
      console.table(reservations.map(r => ({
        category: r.category,
        reservationPercent: r.reservationPercent,
        source: r.source,
        verified: r.verified,
      })));
    } else {
      console.log(`  ipo_reservations rows: NONE`);
    }

    const gmpHist = await db
      .select()
      .from(ipoGmpHistoryTable)
      .where(eq(ipoGmpHistoryTable.ipoId, target.id))
      .orderBy(desc(ipoGmpHistoryTable.recordedAt))
      .limit(3);

    console.log(`[QUERY ipo_gmp_history]: (${gmpHist.length} recent rows)`);
    if (gmpHist.length > 0) {
      console.table(gmpHist.map(h => ({
        gmp: h.gmp,
        gmpPercent: h.gmpPercent,
        estimatedPrice: h.estimatedListingPrice,
        source: h.source,
        recordedAt: h.recordedAt,
      })));
    } else {
      console.log(`  ipo_gmp_history rows: NONE`);
    }

    console.log("\n");
  }

  process.exit(0);
}

runFastAuditAndRepair().catch((err) => console.error(err));
