import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { sql, ilike } from "drizzle-orm";

async function debugStep1And2() {
  const upcomingNames = ["Purple Style Labs", "Deepa Jewellers", "Rays of Belief"];

  console.log("========================================================");
  console.log("STEP 1 — CHECK GMP DATABASE FOR UPCOMING IPOS");
  console.log("========================================================");

  for (const name of upcomingNames) {
    const rows: any = await db.execute(sql`
      SELECT id, name, status, open_date, close_date, gmp, gmp_percent
      FROM ipos
      WHERE name ILIKE ${`%${name}%`};
    `);

    const list = rows.rows || rows;
    console.log(`\n--- Company: ${name} ---`);
    if (list.length === 0) {
      console.log(`NO DB RECORD FOUND FOR ${name}`);
    } else {
      for (const item of list) {
        console.log(`ID: ${item.id}`);
        console.log(`Name: ${item.name}`);
        console.log(`Status: ${item.status}`);
        console.log(`Open Date: ${item.open_date}`);
        console.log(`Close Date: ${item.close_date}`);
        console.log(`gmp = ${item.gmp ?? null}`);
        console.log(`gmp_percent = ${item.gmp_percent ?? null}`);

        console.log(`\nSTEP 2 — CHECK GMP HISTORY FOR ${item.id}`);
        const history: any = await db.execute(sql`
          SELECT ipo_id, gmp, gmp_percent, source, recorded_at
          FROM ipo_gmp_history
          WHERE ipo_id = ${item.id}
          ORDER BY recorded_at DESC
          LIMIT 10;
        `);
        const hList = history.rows || history;
        if (hList.length === 0) {
          console.log("GMP History: EMPTY (GMP collector has not saved history)");
        } else {
          console.table(hList);
        }
      }
    }
  }

  process.exit(0);
}

debugStep1And2().catch(err => {
  console.error(err);
  process.exit(1);
});
