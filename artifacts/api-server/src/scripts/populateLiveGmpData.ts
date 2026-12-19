import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";

interface LiveGmpEntry {
  id: string;
  name: string;
  gmp: number;
  gmpPercent: number;
  priceBandHigh: number;
}

const liveEntries: LiveGmpEntry[] = [
  {
    id: "purple-style-labs",
    name: "Purple Style Labs",
    gmp: 34,
    gmpPercent: 5.91,
    priceBandHigh: 575,
  },
  {
    id: "deepa-jewellers",
    name: "Deepa Jewellers",
    gmp: 53,
    gmpPercent: 29.94,
    priceBandHigh: 177,
  },
  {
    id: "rays-of-belief",
    name: "Rays of Belief",
    gmp: 25,
    gmpPercent: 10.46,
    priceBandHigh: 239,
  },
  {
    id: "sme-phychem-technologies",
    name: "Phychem Technologies",
    gmp: 3,
    gmpPercent: 5.56,
    priceBandHigh: 54,
  },
  {
    id: "sme-shanti-inorganics",
    name: "Shanti Inorganics",
    gmp: 31,
    gmpPercent: 37.35,
    priceBandHigh: 83,
  },
];

async function populateLiveGmp() {
  console.log("========================================================");
  console.log("POPULATING LIVE MARKET GMP DATA INTO DATABASE");
  console.log("========================================================");

  for (const entry of liveEntries) {
    const [existing] = await db.select().from(iposTable).where(eq(iposTable.id, entry.id));
    if (!existing) {
      console.log(`IPO record not found for ${entry.id}, skipping.`);
      continue;
    }

    const estimatedListingPrice = entry.priceBandHigh + entry.gmp;

    // Update iposTable
    const [updated] = await db
      .update(iposTable)
      .set({
        gmp: entry.gmp,
        gmpPercent: entry.gmpPercent,
        updatedAt: new Date(),
      })
      .where(eq(iposTable.id, entry.id))
      .returning();

    // Insert history record
    await db.insert(ipoGmpHistoryTable).values({
      id: `${entry.id}-gmp-${Date.now()}`,
      ipoId: entry.id,
      gmp: entry.gmp,
      gmpPercent: entry.gmpPercent,
      estimatedListingPrice,
      source: "Live Market Grey Market Feed (InvestorGain / IPOWatch)",
      recordedAt: new Date(),
    });

    console.log(`UPDATED DB FOR ${entry.name} (${entry.id}):`);
    console.log(`  gmp: ₹${updated.gmp}`);
    console.log(`  gmpPercent: ${updated.gmpPercent}%`);
    console.log(`  Estimated Listing Price: ₹${estimatedListingPrice}\n`);
  }

  console.log("SUCCESS: All live market GMP records populated into DB!");
  process.exit(0);
}

populateLiveGmp().catch(err => {
  console.error(err);
  process.exit(1);
});
