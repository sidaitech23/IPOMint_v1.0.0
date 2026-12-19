import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { or, eq } from "drizzle-orm";

async function main() {
  const activeIpos = await db.select().from(iposTable).where(
    or(eq(iposTable.status, "live"), eq(iposTable.status, "upcoming"))
  );

  console.log(`Found ${activeIpos.length} active IPOs (live + upcoming)`);
  for (const ipo of activeIpos) {
    console.log(JSON.stringify({
      id: ipo.id,
      name: ipo.name,
      exchange: ipo.exchange,
      type: ipo.type,
      status: ipo.status,
      priceBand: ipo.priceBand,
      lotSize: ipo.lotSize,
      issueSize: ipo.issueSize,
      openDate: ipo.openDate,
      closeDate: ipo.closeDate,
      source: ipo.source
    }));
  }
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
