import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { computeLiveStatus, parseIpoDate, getCurrentIST } from "../lib/ipoDateUtils";

async function checkStatus() {
  console.log("Current IST time:", getCurrentIST().toISOString());

  const result: any = await db.execute(sql`
    SELECT id, name, symbol, status, open_date, close_date, listing_date, gmp, gmp_percent
    FROM ipos;
  `);

  const allIpos = result.rows || result;
  console.log(`Total IPOs in DB: ${allIpos.length}`);

  let liveCount = 0;
  const shouldBeLive: any[] = [];

  for (const ipo of allIpos) {
    const calcStatus = computeLiveStatus(ipo.open_date, ipo.close_date, ipo.listing_date);
    if (calcStatus === "live" || ipo.status === "live" || ipo.status === "open") {
      liveCount++;
      shouldBeLive.push({
        id: ipo.id,
        name: ipo.name,
        dbStatus: ipo.status,
        calcStatus,
        openDate: ipo.open_date,
        closeDate: ipo.close_date,
        gmp: ipo.gmp
      });
    }
  }

  console.log(`Live / Open IPOs count: ${liveCount}`);
  console.log(JSON.stringify(shouldBeLive, null, 2));

  console.log("\n--- Checking IPOs with status = 'upcoming' ---");
  const upcoming = allIpos.filter((i: any) => i.status === "upcoming");
  console.log(`Upcoming IPOs count: ${upcoming.length}`);
  console.table(upcoming.slice(0, 15).map((i: any) => ({
    id: i.id,
    name: i.name,
    status: i.status,
    calcStatus: computeLiveStatus(i.open_date, i.close_date, i.listing_date),
    open: i.open_date,
    close: i.close_date,
    gmp: i.gmp
  })));

  process.exit(0);
}

checkStatus().catch(err => {
  console.error(err);
  process.exit(1);
});
