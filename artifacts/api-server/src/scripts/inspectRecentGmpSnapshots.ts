import "../loadEnv";
import { db, ipoGmpHistoryTable, iposTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";

async function main() {
  const gmpRows = await db
    .select({
      id: ipoGmpHistoryTable.id,
      ipoId: ipoGmpHistoryTable.ipoId,
      gmp: ipoGmpHistoryTable.gmp,
      gmpPercent: ipoGmpHistoryTable.gmpPercent,
      estimatedListingPrice: ipoGmpHistoryTable.estimatedListingPrice,
      source: ipoGmpHistoryTable.source,
      recordedAt: ipoGmpHistoryTable.recordedAt,
    })
    .from(ipoGmpHistoryTable)
    .orderBy(desc(ipoGmpHistoryTable.recordedAt))
    .limit(20);

  console.log(`Inspecting latest ${gmpRows.length} GMP history snapshots:`);
  for (const r of gmpRows) {
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, r.ipoId)).limit(1);
    console.log(JSON.stringify({
      historyId: r.id,
      ipoId: r.ipoId,
      issuer: ipo?.name ?? "UNKNOWN",
      exchange: ipo?.exchange,
      type: ipo?.type,
      priceBand: ipo?.priceBand,
      gmp: r.gmp,
      gmpPercent: r.gmpPercent,
      estimatedListingPrice: r.estimatedListingPrice,
      source: r.source,
      recordedAt: r.recordedAt
    }, null, 2));
  }
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
