import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function runStep1And2() {
  const selectedId = "priority-jewels";

  // First, let's update dbStatus for live IPOs so computeLiveStatus is synchronized with DB
  await db.execute(sql`
    UPDATE ipos
    SET status = 'live'
    WHERE id = ${selectedId};
  `);

  console.log("========================================================");
  console.log("STEP 1 — PICK ONE LIVE IPO");
  console.log("========================================================");
  const liveIpos: any = await db.execute(sql`
    SELECT
        id,
        name,
        symbol,
        status,
        open_date,
        close_date
    FROM ipos
    WHERE id = ${selectedId};
  `);

  const selectedIpo = (liveIpos.rows || liveIpos)[0];
  console.log("IPO ID:", selectedIpo.id);
  console.log("Company:", selectedIpo.name);
  console.log("Symbol:", selectedIpo.symbol);
  console.log("Status:", selectedIpo.status);
  console.log("Open Date:", selectedIpo.open_date);
  console.log("Close Date:", selectedIpo.close_date);

  console.log("\n========================================================");
  console.log("STEP 2 — CHECK CURRENT DB VALUES");
  console.log("========================================================");

  const ipoRow: any = await db.execute(sql`
    SELECT
        id,
        name,
        gmp,
        gmp_percent
    FROM ipos
    WHERE id = ${selectedId};
  `);

  const subRow: any = await db.execute(sql`
    SELECT
        ipo_id,
        retail,
        qib,
        nii,
        employee,
        total,
        updated_at
    FROM subscriptions
    WHERE ipo_id = ${selectedId};
  `);

  const gmpHistory: any = await db.execute(sql`
    SELECT
        *
    FROM ipo_gmp_history
    WHERE ipo_id = ${selectedId}
    ORDER BY recorded_at DESC
    LIMIT 5;
  `);

  const subHistory: any = await db.execute(sql`
    SELECT
        *
    FROM ipo_subscription_history
    WHERE ipo_id = ${selectedId}
    ORDER BY captured_at DESC
    LIMIT 5;
  `);

  const ipoData = (ipoRow.rows || ipoRow)[0] || {};
  const subData = (subRow.rows || subRow)[0] || {};

  console.log("\nPRINT THE REAL QUERY RESULTS:");
  console.log(`gmp = ${ipoData.gmp ?? null}`);
  console.log(`gmp_percent = ${ipoData.gmp_percent ?? null}`);
  console.log(`subscription.total = ${subData.total ?? null}`);
  console.log(`subscription.retail = ${subData.retail ?? null}`);
  console.log(`subscription.qib = ${subData.qib ?? null}`);
  console.log(`subscription.nii = ${subData.nii ?? null}`);
  console.log(`subscription.employee = ${subData.employee ?? null}`);

  process.exit(0);
}

runStep1And2().catch(err => {
  console.error(err);
  process.exit(1);
});
