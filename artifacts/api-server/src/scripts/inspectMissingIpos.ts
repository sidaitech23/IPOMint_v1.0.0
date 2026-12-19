import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, ipoSourceDataTable } from "@workspace/db";
import { ilike, or, eq, sql } from "drizzle-orm";

async function main() {
  const bombayComp = await db.select().from(companiesTable).where(
    or(
      ilike(companiesTable.legalName, "%Bombay Coated%"),
      ilike(companiesTable.displayName, "%Bombay Coated%"),
      ilike(companiesTable.id, "%bombay%")
    )
  );
  console.log("Bombay in companiesTable:", bombayComp);

  const mkComp = await db.select().from(companiesTable).where(
    or(
      ilike(companiesTable.legalName, "%M.K%"),
      ilike(companiesTable.displayName, "%M.K%"),
      ilike(companiesTable.id, "%mk-sons%"),
      ilike(companiesTable.id, "%m-k-sons%")
    )
  );
  console.log("MK Sons in companiesTable:", mkComp);

  const sourcesBombay = await db.select().from(ipoSourceDataTable).where(eq(ipoSourceDataTable.ipoId, "bombay-coated-and-specia"));
  console.log("Sources for Bombay Coated:", sourcesBombay.map(s => ({ field: s.fieldName, val: s.fieldValue, url: s.sourceUrl, src: s.source })));

  const sourcesMK = await db.select().from(ipoSourceDataTable).where(eq(ipoSourceDataTable.ipoId, "m-k-sons-fine-jewels"));
  console.log("Sources for MK Sons:", sourcesMK.map(s => ({ field: s.fieldName, val: s.fieldValue, url: s.sourceUrl, src: s.source })));

  const docsBombay = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, "bombay-coated-and-specia"));
  console.log("Docs for Bombay Coated:", docsBombay.length);

  const docsMK = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, "m-k-sons-fine-jewels"));
  console.log("Docs for MK Sons:", docsMK.length);

  const [missingCount] = await db.select({ count: sql`count(*)::int` }).from(iposTable).where(sql`company_id IS NULL`);
  console.log("\nIPOs with company_id IS NULL:", missingCount?.count);

  // Sample 5 IPOs with missing company_id
  const missingSamples = await db.select({ id: iposTable.id, name: iposTable.name, type: iposTable.type, symbol: iposTable.symbol }).from(iposTable).where(sql`company_id IS NULL`).limit(10);
  console.log("Sample missing IPOs:", missingSamples);

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
