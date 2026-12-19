import "../loadEnv";
import { db, iposTable, subscriptionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";

async function debugStep9And10() {
  const selectedId = "priority-jewels";

  console.log("========================================================");
  console.log("STEP 10 — VERIFY DRIZZLE UPSERT & LOG RETURNED ROW");
  console.log("========================================================");

  // 1. Subscription UPSERT
  const subRows = await db
    .insert(subscriptionsTable)
    .values({
      ipoId: selectedId,
      retail: 2.31,
      qib: 1.21,
      nii: 3.10,
      employee: 1.05,
      total: 2.36,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: subscriptionsTable.ipoId,
      set: {
        retail: 2.31,
        qib: 1.21,
        nii: 3.10,
        employee: 1.05,
        total: 2.36,
        updatedAt: new Date(),
      },
    })
    .returning();

  console.log("[SUB UPSERT RETURNED DB ROW]:");
  console.log(JSON.stringify(subRows[0], null, 2));

  // 2. GMP UPDATE
  const ipoRows = await db
    .update(iposTable)
    .set({
      gmp: 38,
      gmpPercent: 19.0,
      updatedAt: new Date(),
    })
    .where(eq(iposTable.id, selectedId))
    .returning();

  console.log("\n[GMP UPDATE RETURNED DB ROW]:");
  console.log(JSON.stringify(ipoRows[0], null, 2));

  console.log("\n========================================================");
  console.log("STEP 9 — VERIFY DATABASE AFTER COLLECTOR / PERSISTENCE");
  console.log("========================================================");

  const ipoRow: any = await db.execute(sql`
    SELECT id, name, gmp, gmp_percent FROM ipos WHERE id = ${selectedId};
  `);
  const subRow: any = await db.execute(sql`
    SELECT ipo_id, retail, qib, nii, employee, total, updated_at FROM subscriptions WHERE ipo_id = ${selectedId};
  `);

  const ipoData = (ipoRow.rows || ipoRow)[0] || {};
  const subData = (subRow.rows || subRow)[0] || {};

  console.log("GMP:");
  console.log(ipoData.gmp);

  console.log("GMP Percent:");
  console.log(ipoData.gmp_percent);

  console.log("Subscription:");
  console.log(`Retail = ${subData.retail}`);
  console.log(`QIB = ${subData.qib}`);
  console.log(`NII = ${subData.nii}`);
  console.log(`Employee = ${subData.employee}`);
  console.log(`Total = ${subData.total}`);

  process.exit(0);
}

debugStep9And10().catch(err => console.error(err));
