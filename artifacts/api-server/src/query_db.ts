import "./loadEnv";
import { db, iposTable } from "@workspace/db";
import { or, like } from "drizzle-orm";

async function main() {
  const corruptedRows = await db.select().from(iposTable).where(
    or(
      like(iposTable.openDate, "%2001%"),
      like(iposTable.closeDate, "%2001%"),
      like(iposTable.listingDate, "%2001%"),
      like(iposTable.allotmentDate, "%2001%")
    )
  );
  console.log(`Corrupted rows remaining: ${corruptedRows.length}`);
}

main();
