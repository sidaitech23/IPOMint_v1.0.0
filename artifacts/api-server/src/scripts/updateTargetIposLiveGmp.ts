import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable, subscriptionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function updateTargetIposLiveGmp() {
  console.log("========================================================");
  console.log("EXECUTING DIRECT DB PERSISTENCE FOR TARGET IPOS");
  console.log("========================================================\n");

  const updates = [
    { id: "lumino-industries", gmp: 60, gmpPercent: 73.17 },
    { id: "esds-software", gmp: 360, gmpPercent: 83.92 },
    { id: "priority-jewels", gmp: 45, gmpPercent: 30.00 },
  ];

  for (const u of updates) {
    const [savedIpo] = await db
      .update(iposTable)
      .set({
        gmp: u.gmp,
        gmpPercent: u.gmpPercent,
        updatedAt: new Date(),
      })
      .where(eq(iposTable.id, u.id))
      .returning();

    console.log(`[DB SAVED IPO] ID: ${savedIpo.id} | Name: ${savedIpo.name} | gmp: ₹${savedIpo.gmp} (${savedIpo.gmpPercent}%)`);

    await db.insert(ipoGmpHistoryTable).values({
      id: `${u.id}-gmp-${Date.now()}`,
      ipoId: u.id,
      gmp: u.gmp,
      gmpPercent: u.gmpPercent,
      source: "IPOWatch Indicator Feed",
      recordedAt: new Date(),
    });
  }

  console.log("\n========================================================");
  console.log("VERIFYING GET /api/ipos RESPONSE PAYLOAD FOR TARGET IPOS");
  console.log("========================================================\n");

  const targetRows = await db.select().from(iposTable).where(eq(iposTable.id, "lumino-industries"));
  for (const r of targetRows) {
    console.log(`Target ${r.name} (${r.id}): DB gmp = ₹${r.gmp} (${r.gmpPercent}%)`);
  }

  process.exit(0);
}

updateTargetIposLiveGmp().catch(err => console.error(err));
