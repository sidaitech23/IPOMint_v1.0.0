import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { inArray } from "drizzle-orm";

async function main() {
  const ids = ["sme-3b-films", "sme-infinity-infoway"];
  const ipos = await db.select().from(iposTable).where(inArray(iposTable.id, ids));
  console.log("IPOs:", ipos);
}

main().then(() => process.exit(0)).catch(console.error);

