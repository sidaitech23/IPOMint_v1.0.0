import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { isNotNull, and, ne } from "drizzle-orm";

async function main() {
  const rows = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      symbol: iposTable.symbol,
      exchange: iposTable.exchange,
      status: iposTable.status,
    })
    .from(iposTable)
    .where(and(isNotNull(iposTable.symbol), ne(iposTable.symbol, "")))
    .limit(20);

  console.log(`Found ${rows.length} records with non-empty symbols:`);
  for (const r of rows) {
    console.log(`  [${r.id}] Name: "${r.name}", Symbol: "${r.symbol}", Exchange: "${r.exchange}", Status: "${r.status}"`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

