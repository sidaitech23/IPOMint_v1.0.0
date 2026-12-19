import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";

async function main() {
  const smes = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      symbol: iposTable.symbol,
      openDate: iposTable.openDate,
      closeDate: iposTable.closeDate,
      listingDate: iposTable.listingDate,
      status: iposTable.status,
      exchange: iposTable.exchange,
      companyId: iposTable.companyId,
      companyDomain: iposTable.companyDomain,
      logoUrl: iposTable.logoUrl,
    })
    .from(iposTable)
    .where(eq(iposTable.type, "SME"))
    .orderBy(desc(iposTable.openDate))
    .limit(30);

  console.log(`Found ${smes.length} SME records (showing up to 30):`);
  for (const s of smes) {
    console.log(`  ID: ${s.id.padEnd(35)} Name: ${s.name.padEnd(35)} Open: ${s.openDate} Status: ${s.status}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

